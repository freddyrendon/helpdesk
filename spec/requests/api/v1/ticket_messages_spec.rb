require "rails_helper"

RSpec.describe "Ticket messages", type: :request do
  let(:organization) { create(:organization) }
  let!(:agent) { create(:user, :agent, organization: organization) }
  let!(:customer) { create(:user, organization: organization) }
  let(:ticket) { create(:ticket, :open, organization: organization, requester: customer) }

  before do
    create(:ticket_message, ticket: ticket, author: customer, body: "Public question")
    create(:ticket_message, :internal, ticket: ticket, author: agent, body: "Secret note")
  end

  describe "GET /tickets/:number/messages" do
    it "excludes internal notes for the customer" do
      sign_in_as(customer)

      get "/api/v1/tickets/#{ticket.number}/messages"

      expect(response).to have_http_status(:ok)
      expect(json["messages"].pluck("body")).to eq([ "Public question" ])
      expect(response.body).not_to include("Secret note")
    end

    it "includes internal notes for staff" do
      sign_in_as(agent)

      get "/api/v1/tickets/#{ticket.number}/messages"

      expect(json["messages"].pluck("body", "internal")).to eq([ [ "Public question", false ], [ "Secret note", true ] ])
      expect(json["messages"].last["author"]).to include("id" => agent.id, "staff" => true)
    end

    it "returns 404 for another customer's ticket and for another organization's" do
      sign_in_as(create(:user, organization: organization))
      get "/api/v1/tickets/#{ticket.number}/messages"
      expect(response).to have_http_status(:not_found)

      reset!
      sign_in_as(create(:user, :agent))
      get "/api/v1/tickets/#{ticket.number}/messages"
      expect(response).to have_http_status(:not_found)
    end
  end

  describe "POST /tickets/:number/messages" do
    it "lets staff mark a reply as AI generated" do
      sign_in_as(agent)

      post "/api/v1/tickets/#{ticket.number}/messages",
           params: { body: "Suggested reply", ai_generated: true }, as: :json

      expect(response).to have_http_status(:created)
      expect(json["message"]).to include("ai_generated" => true)
      expect(ticket.messages.find_by!(body: "Suggested reply")).to be_ai_generated
    end

    it "ignores ai_generated from a customer" do
      sign_in_as(customer)

      post "/api/v1/tickets/#{ticket.number}/messages",
           params: { body: "Not from a robot", ai_generated: true }, as: :json

      expect(response).to have_http_status(:created)
      expect(ticket.messages.find_by!(body: "Not from a robot")).not_to be_ai_generated
    end

    it "reopens a solved ticket when the customer replies" do
      ticket.update!(status: "solved")
      sign_in_as(customer)

      post "/api/v1/tickets/#{ticket.number}/messages", params: { body: "Still broken" }, as: :json

      expect(response).to have_http_status(:created)
      expect(json["message"]).to include("body" => "Still broken", "internal" => false)
      expect(ticket.reload.status).to eq("open")
    end

    it "never lets a customer post an internal note" do
      sign_in_as(customer)

      post "/api/v1/tickets/#{ticket.number}/messages", params: { body: "Sneaky", internal: true }, as: :json

      expect(response).to have_http_status(:created)
      expect(ticket.messages.last.internal).to be(false)
    end

    it "sets first_responded_at on the first public staff reply, not on a note" do
      sign_in_as(agent)

      post "/api/v1/tickets/#{ticket.number}/messages", params: { body: "Looking", internal: true }, as: :json
      expect(ticket.reload.first_responded_at).to be_nil

      post "/api/v1/tickets/#{ticket.number}/messages", params: { body: "Fixed it" }, as: :json
      expect(ticket.reload.first_responded_at).to be_present
    end

    it "lets staff reply and set the status in one request" do
      sign_in_as(agent)

      post "/api/v1/tickets/#{ticket.number}/messages", params: { body: "Done", status: "solved" }, as: :json

      expect(response).to have_http_status(:created)
      expect(ticket.reload.status).to eq("solved")
      expect(ticket.events.order(:id).pluck(:action)).to eq(%w[commented status_changed])
    end

    it "does not let an agent set the status of a teammate's ticket through a reply" do
      ticket.update!(assignee: create(:user, :agent, organization: organization))
      sign_in_as(agent)

      post "/api/v1/tickets/#{ticket.number}/messages", params: { body: "Closing", status: "closed" }, as: :json

      expect(response).to have_http_status(:forbidden)
      expect(ticket.reload.status).to eq("open")
      expect(ticket.messages.count).to eq(2)
    end

    it "still lets that agent reply without a status" do
      ticket.update!(assignee: create(:user, :agent, organization: organization))
      sign_in_as(agent)

      post "/api/v1/tickets/#{ticket.number}/messages", params: { body: "Adding context", internal: true }, as: :json

      expect(response).to have_http_status(:created)
    end

    it "rejects an empty body" do
      sign_in_as(agent)

      post "/api/v1/tickets/#{ticket.number}/messages", params: { body: " " }, as: :json

      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to eq([ "Body can't be blank" ])
    end

    it "does not let a customer reply on a closed ticket" do
      ticket.update!(status: "closed")
      sign_in_as(customer)

      post "/api/v1/tickets/#{ticket.number}/messages", params: { body: "Hello?" }, as: :json

      expect(response).to have_http_status(:forbidden)
    end
  end
end
