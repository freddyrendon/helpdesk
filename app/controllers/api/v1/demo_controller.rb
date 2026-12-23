module Api
  module V1
    # One-click demo sign-in. POST /demo gives the visitor a private sandbox, a
    # fresh clone of the demo template (or the live one their session is
    # already in), signed in as a persona; POST /demo/switch changes persona
    # inside it. Both answer with the /me payload.
    class DemoController < BaseController
      PERSONAS = %w[admin lead agent customer].freeze

      allow_unauthenticated_access only: :create
      # Anyone may start a demo; they only ever get a sandbox of their own.
      skip_after_action :verify_authorized, only: :create

      # Each new sandbox is a full organization; going back into one's own is free.
      rate_limit to: 10, within: 10.minutes, only: :create, unless: :live_sandbox,
                 with: -> { render_error "rate_limited", :too_many_requests }

      before_action :require_persona

      def create
        return sign_in_as_persona(live_sandbox, :ok) if live_sandbox

        template = Organization.find_by(template: true)
        return render_error("demo_unavailable", :service_unavailable) unless template

        sign_in_as_persona(SandboxCloner.call(template: template), :created)
      end

      def switch
        authorize :demo, :switch?

        sign_in_as_persona(Current.organization, :ok)
      end

      private
        def require_persona
          return if PERSONAS.include?(params[:role])

          render json: { errors: [ "Role must be one of #{PERSONAS.join(', ')}" ] }, status: :unprocessable_content
        end

        # The sandbox this visitor's session is in, unless it is due for purging.
        def live_sandbox
          return @live_sandbox if defined?(@live_sandbox)

          organization = resume_session && Current.organization
          live = organization&.sandbox? && organization.last_active_at&.after?(SandboxPurgeJob::IDLE.ago)
          @live_sandbox = live ? organization : nil
        end

        def sign_in_as_persona(organization, status)
          persona = organization.users.find_by(demo_persona: params[:role], active: true)
          return render_error("persona_unavailable", :unprocessable_content) unless persona

          organization.touch(:last_active_at)
          start_new_session_for persona
          render "api/v1/me/show", status: status
        end
    end
  end
end
