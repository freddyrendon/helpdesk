require "rails_helper"

RSpec.describe "API docs", type: :request do
  it "serves the OpenAPI document and Swagger UI" do
    get "/api-docs/v1/swagger.yaml"
    expect(response).to have_http_status(:ok)
    expect(response.body).to include("/api/v1/tickets/{number}")

    get "/api-docs/index.html"
    expect(response).to have_http_status(:ok)
    expect(response.body).to include("swagger")
  end
end
