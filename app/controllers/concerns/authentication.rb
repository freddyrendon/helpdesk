# Cookie-session authentication, adapted from the Rails generator for a JSON API.
module Authentication
  extend ActiveSupport::Concern

  included do
    before_action :require_authentication
  end

  class_methods do
    def allow_unauthenticated_access(**options)
      skip_before_action :require_authentication, **options
    end
  end

  private
    def require_authentication
      resume_session || request_authentication
    end

    def resume_session
      Current.session = find_session_by_cookie
      return unless Current.session

      Current.user = Current.session.user
      Current.organization = Current.user.organization
      Current.session
    end

    def find_session_by_cookie
      id = cookies.signed[:session_id]
      Session.joins(:user).merge(User.where(active: true)).find_by(id: id) if id
    end

    # A cookie that no longer resolves means the session, user or whole
    # organization (a purged sandbox) is gone, which the SPA treats differently.
    def request_authentication
      error = cookies[:session_id].present? ? "session_expired" : "unauthenticated"
      cookies.delete(:session_id)
      render json: { error: error }, status: :unauthorized
    end

    def start_new_session_for(user)
      # One session per browser: whatever this visitor's cookie still opens is closed,
      # with the sockets it authorized (a demo visitor switching persona, say).
      if (previous = find_session_by_cookie)
        previous.destroy
        begin
          previous.user.disconnect_cable
        rescue StandardError => error
          # The old sockets fail to authorize on their next reconnect anyway.
          Rails.error.report(error, handled: true)
        end
      end
      reset_session
      Current.session = user.sessions.create!(user_agent: request.user_agent, ip_address: request.remote_ip)
      Current.user = user
      Current.organization = user.organization
      cookies.signed.permanent[:session_id] =
        { value: Current.session.id, httponly: true, same_site: :lax, secure: Rails.env.production? }
    end

    def terminate_session
      Current.session.destroy
      cookies.delete(:session_id)
      reset_session
      # The tab's socket was opened with this session's cookie.
      Current.user.disconnect_cable
    end
end
