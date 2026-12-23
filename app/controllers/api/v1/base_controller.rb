module Api
  module V1
    class BaseController < ApplicationController
      include ActionController::Cookies
      include ActionController::RequestForgeryProtection
      include Pundit::Authorization
      include Authentication

      CSRF_COOKIE = "CSRF-TOKEN"

      # The SPA sends flat JSON; wrapping would add a duplicate, unpermitted root key.
      wrap_parameters false

      # ActionController::API does not receive the app's forgery settings, so set them here.
      self.allow_forgery_protection = Rails.configuration.action_controller.allow_forgery_protection != false
      self.forgery_protection_origin_check = true

      protect_from_forgery with: :exception
      before_action :touch_organization_activity

      after_action :set_csrf_cookie
      after_action :verify_authorized, unless: -> { action_name == "index" }
      after_action :verify_policy_scoped, if: -> { action_name == "index" }

      rescue_from ActiveRecord::RecordNotFound do
        render_error "not_found", :not_found
      end
      rescue_from Pundit::NotAuthorizedError do
        render_error "forbidden", :forbidden
      end
      rescue_from ActiveRecord::RecordInvalid do |exception|
        render json: { errors: exception.record.errors.full_messages }, status: :unprocessable_content
      end
      # A concurrent write won a race that the model validations could not see.
      rescue_from ActiveRecord::RecordNotUnique do |exception|
        # Index names end in the column: index_users_on_email, ..._on_organization_id_and_slug.
        field = exception.message[/index_\w+_(?:on|and)_(email|slug)\b/, 1]
        render json: { errors: [ "#{field&.capitalize || 'Record'} has already been taken" ] },
               status: :unprocessable_content
      end
      rescue_from ActionController::InvalidAuthenticityToken do
        render_error "invalid_csrf_token", :unprocessable_content
      end

      private
        def pundit_user
          Current.user
        end

        # Takes only these keys, so route and extra params are not logged as unpermitted.
        def permitted(*keys)
          params.slice(*keys).permit(*keys)
        end

        def render_error(error, status)
          render json: { error: error }, status: status
        end

        # The SPA echoes this cookie back in the X-CSRF-Token header.
        def set_csrf_cookie
          return unless protect_against_forgery?

          cookies[CSRF_COOKIE] = { value: form_authenticity_token, same_site: :lax, secure: Rails.env.production? }
        end

        # Sandboxes expire on inactivity; one write a minute is precise enough.
        def touch_organization_activity
          organization = Current.organization
          return unless organization
          return if organization.last_active_at&.after?(1.minute.ago)

          organization.update_column(:last_active_at, Time.current)
        end
    end
  end
end
