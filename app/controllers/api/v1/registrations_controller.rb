module Api
  module V1
    class RegistrationsController < BaseController
      allow_unauthenticated_access
      # Anyone may sign up; the role is fixed by the endpoint, never by params.
      skip_after_action :verify_authorized

      rate_limit to: 10, within: 3.minutes,
                 with: -> { render_error "rate_limited", :too_many_requests }

      # A new workspace and its first admin.
      def create
        return render_error("signups_disabled", :forbidden) unless Organization.signups_enabled?

        user = Organization.transaction do
          organization = Organization.create_with_unique_slug!(name: params[:organization_name], last_active_at: Time.current)
          organization.install_defaults!
          organization.users.create!(user_params.merge(role: "admin"))
        end

        sign_up user
      end

      # A customer joining an existing organization through its portal.
      def create_customer
        organization = Organization.with_portal.find_by!(slug: params[:org_slug])
        # A demo sandbox is private to its visitor: nobody else may join it.
        raise ActiveRecord::RecordNotFound if organization.sandbox? && !signed_in_to?(organization)

        sign_up organization.users.create!(user_params.merge(role: "customer"))
      end

      private
        def signed_in_to?(organization)
          resume_session.present? && Current.organization == organization
        end

        def user_params
          permitted(:name, :email, :password)
        end

        def sign_up(user)
          start_new_session_for user
          render "api/v1/me/show", status: :created
        end
    end
  end
end
