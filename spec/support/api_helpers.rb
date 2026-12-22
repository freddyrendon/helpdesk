module ApiHelpers
  def sign_in_as(user, password: "password123")
    post "/api/v1/session", params: { email: user.email, password: password }, as: :json
    expect(response).to have_http_status(:ok)
  end

  def json
    response.parsed_body
  end

  # The test environment turns CSRF protection off; this turns it back on.
  def with_forgery_protection
    previous = Api::V1::BaseController.allow_forgery_protection
    Api::V1::BaseController.allow_forgery_protection = true
    yield
  ensure
    Api::V1::BaseController.allow_forgery_protection = previous
  end
end

RSpec.configure do |config|
  config.include ApiHelpers, type: :request
  config.include ActiveSupport::Testing::TimeHelpers
end
