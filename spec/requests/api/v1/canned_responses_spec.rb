require "rails_helper"

RSpec.describe "Canned responses", type: :request do
  let(:organization) { create(:organization, name: "Acme") }
  let(:lead) { create(:user, :lead, organization: organization) }
  let(:agent) { create(:user, :agent, organization: organization, name: "Dana Reyes") }
  let(:other_agent) { create(:user, :agent, organization: organization) }
  let(:customer) { create(:user, organization: organization, name: "Maria Lopez") }
  let(:ticket) { create(:ticket, organization: organization, requester: customer) }

  def canned(**attributes)
    organization.canned_responses.create!({ title: "Reply", body: "Hello", user: agent }.merge(attributes))
  end

  it "lists shared and own responses by title, never another agent's" do
    canned(title: "B mine")
    canned(title: "A shared", shared: true)
    canned(title: "Theirs", user: other_agent)
    create(:organization).canned_responses.create!(title: "Elsewhere", body: "x", shared: true)
    sign_in_as(agent)

    get "/api/v1/canned_responses"

    expect(json["canned_responses"].pluck("title")).to eq([ "A shared", "B mine" ])
  end

  it "lets agents create personal responses but not shared ones; leads may" do
    sign_in_as(agent)
    post "/api/v1/canned_responses", params: { title: "Hi", body: "Hello there" }, as: :json
    expect(response).to have_http_status(:created)
    expect(json["canned_response"]).to include("title" => "Hi", "body" => "Hello there",
                                               "shared" => false, "user_id" => agent.id)

    post "/api/v1/canned_responses", params: { title: "Hi", body: "x", shared: true }, as: :json
    expect(response).to have_http_status(:forbidden)

    reset!
    sign_in_as(lead)
    post "/api/v1/canned_responses", params: { title: "Hi", body: "x", shared: true }, as: :json
    expect(response).to have_http_status(:created)
    expect(json["canned_response"]).to include("shared" => true, "user_id" => nil)
  end

  it "requires a title and body" do
    sign_in_as(agent)

    post "/api/v1/canned_responses", params: { title: "", body: "" }, as: :json

    expect(response).to have_http_status(:unprocessable_content)
    expect(json["errors"]).to include("Title can't be blank", "Body can't be blank")
  end

  it "lets agents change only their own personal responses" do
    mine = canned
    theirs = canned(user: other_agent)
    shared = canned(shared: true)
    sign_in_as(agent)

    patch "/api/v1/canned_responses/#{mine.id}", params: { body: "Changed" }, as: :json
    expect(mine.reload.body).to eq("Changed")
    patch "/api/v1/canned_responses/#{mine.id}", params: { shared: true }, as: :json
    expect(response).to have_http_status(:forbidden)

    [ theirs, shared ].each do |record|
      patch "/api/v1/canned_responses/#{record.id}", params: { body: "Taken" }, as: :json
      expect(response).to have_http_status(:forbidden)
      delete "/api/v1/canned_responses/#{record.id}"
      expect(response).to have_http_status(:forbidden)
    end

    delete "/api/v1/canned_responses/#{mine.id}"
    expect(response).to have_http_status(:no_content)
  end

  it "lets a lead change and delete shared responses" do
    shared = canned(shared: true)
    sign_in_as(lead)

    patch "/api/v1/canned_responses/#{shared.id}", params: { title: "New" }, as: :json
    expect(shared.reload.title).to eq("New")

    delete "/api/v1/canned_responses/#{shared.id}"
    expect(response).to have_http_status(:no_content)
  end

  it "returns 404 for another organization's response" do
    foreign = create(:organization).canned_responses.create!(title: "x", body: "x", shared: true)
    sign_in_as(lead)

    patch "/api/v1/canned_responses/#{foreign.id}", params: { title: "y" }, as: :json
    expect(response).to have_http_status(:not_found)
    delete "/api/v1/canned_responses/#{foreign.id}"
    expect(response).to have_http_status(:not_found)
    post "/api/v1/canned_responses/#{foreign.id}/render", params: { ticket_number: ticket.number }, as: :json
    expect(response).to have_http_status(:not_found)
  end

  it "forbids customers" do
    shared = canned(shared: true)
    sign_in_as(customer)

    get "/api/v1/canned_responses"
    expect(response).to have_http_status(:forbidden)
    post "/api/v1/canned_responses", params: { title: "x", body: "x" }, as: :json
    expect(response).to have_http_status(:forbidden)
    patch "/api/v1/canned_responses/#{shared.id}", params: { title: "x" }, as: :json
    expect(response).to have_http_status(:forbidden)
    delete "/api/v1/canned_responses/#{shared.id}"
    expect(response).to have_http_status(:forbidden)
    post "/api/v1/canned_responses/#{shared.id}/render", params: { ticket_number: ticket.number }, as: :json
    expect(response).to have_http_status(:forbidden)
  end

  describe "render" do
    def render_body(record, number = ticket.number)
      post "/api/v1/canned_responses/#{record.id}/render", params: { ticket_number: number }, as: :json
    end

    it "substitutes the placeholders and leaves unknown ones as they are" do
      record = canned(shared: true, body: "Hi {{requester.first_name}} ({{requester.name}}), " \
                                          "#{'ticket #'}{{ticket.number}}. {{agent.name}} at {{organization.name}} " \
                                          "{{requester.phone}} {{ agent.name }}")
      sign_in_as(agent)

      render_body(record)

      expect(response).to have_http_status(:ok)
      expect(json).to eq("body" => "Hi Maria (Maria Lopez), ticket ##{ticket.number}. Dana Reyes at Acme " \
                                   "{{requester.phone}} {{ agent.name }}")
    end

    it "does not expand placeholders that arrive inside a substituted value" do
      customer.update!(name: "{{agent.name}}")
      sign_in_as(agent)

      render_body(canned(body: "{{requester.name}}"))

      expect(json["body"]).to eq("{{agent.name}}")
    end

    it "forbids another agent's personal response" do
      record = canned(user: other_agent)
      sign_in_as(agent)

      render_body(record)

      expect(response).to have_http_status(:forbidden)
    end

    it "returns 404 for a ticket the user cannot see" do
      foreign = create(:ticket, number: 9999)
      sign_in_as(agent)

      render_body(canned, foreign.number)

      expect(response).to have_http_status(:not_found)
    end
  end
end
