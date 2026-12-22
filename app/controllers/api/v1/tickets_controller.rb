module Api
  module V1
    class TicketsController < BaseController
      include Pagy::Method

      PER_PAGE = 25
      MAX_PER_PAGE = 100
      STAFF_CREATE_FIELDS = %i[subject description priority channel status category_id requester_id
                               assignee_id team_id].freeze
      CUSTOMER_CREATE_FIELDS = %i[subject description priority category_id].freeze
      UPDATE_FIELDS = %i[subject status priority assignee_id team_id category_id].freeze

      before_action :set_ticket, only: %i[show update events]

      def index
        authorize Ticket
        tickets = TicketFilter.new(policy_scope(Current.organization.tickets), params).call
        @pagy, @tickets = pagy(:offset, tickets, limit: PER_PAGE, limit_key: "per_page", client_limit: MAX_PER_PAGE)
        @tickets = @tickets.includes(:requester, :assignee, :team, :category, :tags)
      end

      def show
      end

      def create
        authorize Ticket
        attributes = Current.user.staff? ? staff_create_attributes : customer_create_attributes
        @ticket = TicketUpdater.create(Current.organization, attributes, actor: Current.user)
        render :show, status: :created
      end

      def update
        authorize @ticket, :update?
        changes = permitted(*UPDATE_FIELDS).to_h
        check_references!(changes)
        authorize_assignment!(@ticket, changes)

        TicketUpdater.new(@ticket, actor: Current.user).call(changes.merge(tag_changes))
        render :show
      end

      def events
        authorize @ticket, :events?
        @events = @ticket.events.chronological.includes(:actor)
      end

      private
        def set_ticket
          @ticket = policy_scope(Current.organization.tickets).find_by!(number: params[:number])
          authorize @ticket, :show? if action_name == "show"
        end

        def staff_create_attributes
          attributes = permitted(*STAFF_CREATE_FIELDS).to_h
          check_references!(attributes)
          if attributes["requester_id"].present?
            attributes["requester_id"] = Current.organization.users.customer.find(attributes["requester_id"]).id
          end
          authorize_assignment!(Current.organization.tickets.new, attributes)
          attributes.merge(tags: Array(params[:tags]).map(&:to_s))
        end

        def customer_create_attributes
          attributes = permitted(*CUSTOMER_CREATE_FIELDS).to_h
          check_references!(attributes)
          if attributes["priority"].present? && !Ticket::CUSTOMER_PRIORITIES.include?(attributes["priority"])
            raise ActiveRecord::RecordInvalid, invalid_ticket(:priority, "is not available")
          end
          attributes.merge(requester_id: Current.user.id)
        end

        def tag_changes
          { add_tags: params[:add_tags], remove_tags: params[:remove_tags] }.compact
            .transform_values { |names| Array(names).map(&:to_s) }
        end

        # Records named by id must be in this organization: 404 otherwise.
        def check_references!(attributes)
          { "assignee_id" => Current.organization.users, "team_id" => Current.organization.teams,
            "category_id" => Current.organization.categories }.each do |key, scope|
            scope.find(attributes[key]) if attributes[key].present?
          end
        end

        # Agents may assign only to themselves (or nobody), on create as on update.
        def authorize_assignment!(ticket, attributes)
          return unless attributes.key?("assignee_id")
          return if policy(ticket).assign_to?(attributes["assignee_id"].presence)

          raise Pundit::NotAuthorizedError
        end

        def invalid_ticket(attribute, message)
          Ticket.new.tap { |ticket| ticket.errors.add(attribute, message) }
        end
    end
  end
end
