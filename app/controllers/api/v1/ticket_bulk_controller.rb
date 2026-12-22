module Api
  module V1
    # Applies the same changes to many tickets. Each ticket is authorized and
    # saved on its own, so one failure never blocks the rest.
    class TicketBulkController < BaseController
      MAX_TICKETS = 100
      CHANGE_FIELDS = %i[status priority assignee_id team_id].freeze

      def create
        authorize Ticket, :bulk?
        numbers = Array(params[:numbers]).map(&:to_i).uniq
        unless numbers.size.between?(1, MAX_TICKETS)
          return render json: { errors: [ "Select between 1 and #{MAX_TICKETS} tickets" ] },
                        status: :unprocessable_content
        end

        changes = bulk_changes
        tickets = policy_scope(Current.organization.tickets).where(number: numbers).index_by(&:number)
        failed = []
        numbers.each do |number|
          error = apply(tickets[number], changes)
          failed << { number: number, error: error } if error
        end

        render json: { updated: numbers.size - failed.size, failed: failed }
      end

      private
        def bulk_changes
          source = params.fetch(:changes, {})
          changes = source.respond_to?(:permit) ? source.slice(*CHANGE_FIELDS).permit(*CHANGE_FIELDS).to_h : {}
          Current.organization.users.find(changes["assignee_id"]) if changes["assignee_id"].present?
          Current.organization.teams.find(changes["team_id"]) if changes["team_id"].present?
          %w[add_tags remove_tags].each do |key|
            changes[key] = Array(source[key]).map(&:to_s) if source.respond_to?(:key?) && source.key?(key)
          end
          changes
        end

        # Returns nil on success, or the error to report for this ticket.
        def apply(ticket, changes)
          return "not_found" unless ticket

          ticket_policy = policy(ticket)
          return "forbidden" unless ticket_policy.update?
          return "forbidden" if changes.key?("assignee_id") && !ticket_policy.assign_to?(changes["assignee_id"].presence)

          TicketUpdater.new(ticket, actor: Current.user).call(changes)
          nil
        rescue ActiveRecord::RecordInvalid => e
          e.record.errors.full_messages.to_sentence
        end
    end
  end
end
