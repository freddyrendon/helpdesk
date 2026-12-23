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

      # Always 202, so the answer says nothing about who has an account.
      def create
        user = User.find_by(email: params[:email].to_s)
        AccountMailer.with(user: user).password_reset.deliver_later if user&.may_sign_in? && in_portal?(user)
        head :accepted
      end

      def update
        user = User.find_by_password_reset_token(params[:token])
        return render_error("not_found", :not_found) unless user&.may_sign_in?

        set_password(user) { user.sessions.delete_all }
        user.disconnect_cable
        head :no_content
      end

      private
        # A portal's form names its organization; the staff sign-in page does not.
        def in_portal?(user)
          params[:organization_slug].blank? || user.organization.slug == params[:organization_slug]
        end
    end
  end
end
