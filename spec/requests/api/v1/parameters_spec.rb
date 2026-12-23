require "rails_helper"

RSpec.describe "Request parameters", type: :request do
  def unpermitted_parameters
    seen = []
    subscriber = ->(event) { seen.concat(event.payload[:keys]) }
    ActiveSupport::Notifications.subscribed(subscriber, "unpermitted_parameters.action_controller") { yield }
    seen
  end

  it "does not log unpermitted parameters for ordinary SPA requests" do
    admin = create(:user, :admin)
    organization = admin.organization
    person = { name: "Sam", email: "sam@example.com", password: "password123" }

    seen = unpermitted_parameters do
      post "/api/v1/registrations", params: person.merge(organization_name: "Acme"), as: :json
      post "/api/v1/portal/#{organization.slug}/registrations",
           params: person.merge(email: "kim@example.com"), as: :json
      reset!
      sign_in_as(admin)
      post "/api/v1/users", params: person.merge(email: "lee@example.com", role: "agent"), as: :json
      patch "/api/v1/users/#{organization.users.agent.sole.id}", params: { title: "Lead" }, as: :json
    end

    expect(response).to have_http_status(:ok)
    expect(seen).to eq([])
  end
end
