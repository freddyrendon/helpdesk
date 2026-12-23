# Serves the built SPA (public/index.html) for every page the router owns, so
# deep links and reloads work. Assets and "/" come from the static file server.
class SpaController < ActionController::API
  # These arrive from emailed links with a sign-in token in the query string.
  TOKEN_PATHS = %w[/accept-invite /reset-password].freeze

  def show
    index = Rails.public_path.join("index.html")
    return head :not_found unless index.file?

    # Never let the token travel in a Referer header.
    response.headers["Referrer-Policy"] = "strict-origin" if TOKEN_PATHS.include?(request.path.downcase.chomp("/"))
    response.headers["Cache-Control"] = "no-cache"
    render body: index.read, content_type: "text/html; charset=utf-8"
  end
end
