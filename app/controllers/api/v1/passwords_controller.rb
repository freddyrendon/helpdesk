module Api
  module V1
    class PasswordsController < BaseController
      include PasswordParams

      allow_unauthenticated_access
      # Anyone may ask; only the emailed token changes anything.
      skip_after_action :verify_authorized

      rate_limit to: 5, within: 1.minute, only: :create, name: "create",
                 with: -> { render_error "rate_limited", :too_many_requests }
      rate_limit to: 10, within: 1.minute, only: :update, name: "update",
                 with: -> { render_error "rate_limited", :too_many_requests }

      # Always 202 after the same work, so neither the answer nor its timing says
      # who has an account.
      def create
        PasswordResetJob.perform_later(email: params[:email].to_s, organization_slug: params[:organization_slug].to_s)
        head :accepted
      end

      def update
        user = User.find_by_password_reset_token(params[:token].to_s)
        return render_error("not_found", :not_found) unless user&.may_sign_in?

        set_password(user) { user.sessions.delete_all }
        user.disconnect_cable
        head :no_content
      end
    end
  end
end
