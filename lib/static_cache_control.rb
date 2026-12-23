# Sits in front of ActionDispatch::Static. Vite names everything under /assets/
# after its content, so browsers may keep it for good; the other files in public/
# (index.html above all) keep public_file_server's "no-cache".
class StaticCacheControl
  IMMUTABLE = "public, max-age=31536000, immutable".freeze

  def initialize(app)
    @app = app
  end

  def call(env)
    status, headers, body = @app.call(env)
    headers["cache-control"] = IMMUTABLE if env["PATH_INFO"].start_with?("/assets/") && [ 200, 206, 304 ].include?(status)
    [ status, headers, body ]
  end
end
