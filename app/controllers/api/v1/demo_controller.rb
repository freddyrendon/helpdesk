module Api
  module V1
    # One-click demo sign-in. POST /demo gives the visitor a private sandbox, a
    # fresh clone of the demo template (or the live one their session is
    # already in), signed in as a persona; POST /demo/switch changes persona
    # inside it. Both answer with the /me payload.
    #
    # Sandboxes are capped (DEMO_MAX_SANDBOXES, default 150) so a free-tier
    # database cannot fill up: at the cap the longest-idle sandbox (idle at least
    # SandboxPurgeJob::MAKE_ROOM_IDLE) makes room, or the visitor gets 503 demo_busy.
    class DemoController < BaseController
      PERSONAS = %w[admin lead agent customer].freeze

      allow_unauthenticated_access only: :create
      # Anyone may start a demo; they only ever get a sandbox of their own.
      skip_after_action :verify_authorized, only: :create

      # Each new sandbox is a full organization; going back into one's own is free.
      rate_limit to: 5, within: 1.hour, only: :create, unless: :reusable_sandbox, name: "create",
                 with: -> { render_error "rate_limited", :too_many_requests }
      rate_limit to: 30, within: 1.minute, only: :switch, name: "switch",
                 with: -> { render_error "rate_limited", :too_many_requests }

      before_action :require_persona

      def create
        return sign_in_as_persona(reusable_sandbox, :ok) if reusable_sandbox

        template = Organization.find_by(template: true)
        return render_error("demo_unavailable", :service_unavailable) unless template
        return render_error("demo_busy", :service_unavailable) unless SandboxPurgeJob.make_room(max: max_sandboxes)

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

        # The sandbox this visitor's session is in, unless it is due for purging
        # or the persona asked for was deactivated there (then a fresh one is made).
        def reusable_sandbox
          return @reusable_sandbox if defined?(@reusable_sandbox)

          organization = resume_session && Current.organization
          live = organization&.sandbox? && organization.last_active_at&.after?(SandboxPurgeJob::IDLE.ago) &&
                 organization.users.exists?(demo_persona: params[:role].to_s, active: true)
          @reusable_sandbox = live ? organization : nil
        end

        def max_sandboxes
          Integer(ENV.fetch("DEMO_MAX_SANDBOXES", 150))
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
