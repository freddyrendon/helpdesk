module Api
  module V1
    class InvitationsController < BaseController
      include PasswordParams

      allow_unauthenticated_access
      # The emailed token is the authorization.
      skip_after_action :verify_authorized

      rate_limit to: 10, within: 1.minute,
                 with: -> { render_error "rate_limited", :too_many_requests }

      before_action :set_user

      def show
      end

      def update
        set_password(@user)
        start_new_session_for @user
        render "api/v1/me/show"
      end

      private
        def set_user
          @user = User.find_by_token_for(:invitation, params[:token])
          render_error("not_found", :not_found) unless @user&.invitation_pending? && @user.may_sign_in?
        end
    end
  end
end
