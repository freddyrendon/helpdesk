module Api
  module V1
    # Public feature flags. The SPA also calls this to receive its CSRF cookie.
    class ConfigController < BaseController
      allow_unauthenticated_access
      skip_after_action :verify_authorized

      def show
        render json: { ai_enabled: AiAssistant.enabled?,
                       demo_enabled: Organization.exists?(template: true),
                       signups_enabled: Organization.signups_enabled? }
      end
    end
  end
end
