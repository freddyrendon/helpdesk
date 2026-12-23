module Api
  module V1
    module Portal
      class TicketsController < CustomerController
        include Pagy::Method
        include CustomerTicketParams
        include TicketRateLimit

        PER_PAGE = 25

        before_action :set_ticket, only: :show

        def index
          authorize Ticket
          tickets = TicketFilter.new(policy_scope(Current.organization.tickets), params).call
          @pagy, @tickets = pagy(:offset, tickets, limit: PER_PAGE)
          @tickets = @tickets.includes(:requester, :assignee, :category)
          render "api/v1/tickets/index"
        end

        def show
          authorize @ticket
          @messages = @ticket.public_messages.chronological.includes(:author).with_attached_attachments
        end

        def create
          authorize Ticket
          @ticket = TicketUpdater.create(Current.organization, customer_create_attributes, actor: Current.user)
          render "api/v1/tickets/show", status: :created
        end
      end
    end
  end
end
