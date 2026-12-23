module Api
  module V1
    module Portal
      class CsatController < CustomerController
        before_action :set_ticket

        def create
          authorize @ticket, :rate?
          rating = permitted(:score, :comment)
          TicketUpdater.new(@ticket, actor: Current.user)
                       .submit_csat(score: rating[:score], comment: rating[:comment])
          render "api/v1/tickets/show", status: :created
        end
      end
    end
  end
end
