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
        user = Organization.transaction do
          organization = Organization.create_with_unique_slug!(name: params[:organization_name], last_active_at: Time.current)
          organization.install_defaults!
          organization.users.create!(user_params.merge(role: "admin"))
        end

        sign_up user
      end

      # A customer joining an existing organization through its portal.
      def create_customer
        organization = Organization.where(template: false).find_by!(slug: params[:org_slug])

        sign_up organization.users.create!(user_params.merge(role: "customer"))
      end

      private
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
