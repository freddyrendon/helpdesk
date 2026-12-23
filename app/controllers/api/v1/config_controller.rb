module Api
  module V1
    # Public feature flags. The SPA also calls this to receive its CSRF cookie.
    class ConfigController < BaseController
      allow_unauthenticated_access
      skip_after_action :verify_authorized

      def show
        render json: { ai_enabled: ENV["ANTHROPIC_API_KEY"].present?,
                       demo_enabled: Organization.exists?(template: true) }
      end
    end
  end
end
