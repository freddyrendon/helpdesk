module Api
  module V1
    class CannedResponsesController < BaseController
      include SharedOrPersonalRecords

      before_action :set_canned_response, only: %i[update destroy fill]

      def index
        authorize CannedResponse
        @canned_responses = policy_scope(Current.organization.canned_responses).order(:title, :id)
      end

      def create
        @canned_response = Current.organization.canned_responses.new
        save_record(@canned_response, canned_response_params)
        render :show, status: :created
      end

      def update
        save_record(@canned_response, canned_response_params)
        render :show
      end

      def destroy
        @canned_response.destroy!
        head :no_content
      end

      # POST :id/render. Named fill because controllers already define #render.
      def fill
        ticket = policy_scope(Current.organization.tickets).find_by!(number: params[:ticket_number])
        render json: { body: @canned_response.body_for(ticket, agent: Current.user) }
      end

      private
        def set_canned_response
          @canned_response = Current.organization.canned_responses.find(params[:id])
          authorize @canned_response, action_name == "fill" ? :show? : nil
        end

        def canned_response_params
          permitted(:title, :body, :shared)
        end
    end
  end
end
