module Api
  module V1
    class SessionsController < BaseController
      allow_unauthenticated_access only: :create
      # Signing in and out only ever touches the visitor's own session.
      skip_after_action :verify_authorized

      rate_limit to: 10, within: 3.minutes, only: :create,
                 with: -> { render_error "rate_limited", :too_many_requests }

      def create
        user = User.authenticate_by(email: params[:email].to_s, password: params[:password].to_s)
        # The demo template organization is only ever cloned, never signed in to.
        unless user&.active? && !user.organization.template?
          return render_error("invalid_credentials", :unauthorized)
        end


        start_new_session_for user
        render "api/v1/me/show"
      end

      def destroy
        terminate_session
        head :no_content
      end
    end
  end
end
