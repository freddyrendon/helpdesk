module Api
  module V1
    # The ticket event log. Settings changes are not audited.
    class AuditEventsController < BaseController
      include Pagy::Method

      PER_PAGE = 25

      def index
        authorize TicketEvent
        events = policy_scope(Current.organization.ticket_events)
        action = request.query_parameters["action"] # params[:action] is the controller action
        if action.present? && !TicketEvent::ACTIONS.include?(action)
          return render json: { errors: [ "Unknown action" ] }, status: :unprocessable_content
        end

        events = filtered(events, action).reorder(created_at: :desc, id: :desc)
        @pagy, @events = pagy(:offset, events, limit: PER_PAGE)
        @events = @events.includes(:actor, :ticket)
      end

      private
        def filtered(events, action)
          events = events.where(action: action) if action.present?
          if params[:actor_id].present?
            events = events.where(actor_id: Current.organization.users.find(params[:actor_id].to_s).id)
          end
          events = events.where(tickets: { number: params[:ticket_number].to_s }) if params[:ticket_number].present?
          events
        end
    end
  end
end
