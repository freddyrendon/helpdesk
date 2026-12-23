require "rails_helper"

RSpec.describe "Customer portal tickets", type: :request do
  let(:organization) { create(:organization) }
  let(:customer) { create(:user, organization: organization) }
  let(:agent) { create(:user, :agent, organization: organization) }
  let(:ticket) { create(:ticket, :open, organization: organization, requester: customer) }
  let(:base) { "/api/v1/portal/#{organization.slug}/tickets" }

  describe "access" do
    it "needs a signed-in user" do
      get base
      expect(response).to have_http_status(:unauthorized)
    end

    it "returns 404 for another organization's portal on every endpoint" do
      other = create(:organization)
      foreign = create(:ticket, :solved, organization: other)
      path = "/api/v1/portal/#{other.slug}/tickets"
      sign_in_as(customer)

      [ -> { get path }, -> { get "#{path}/#{foreign.number}" },
        -> { post path, params: { subject: "x" }, as: :json },
        -> { post "#{path}/#{foreign.number}/messages", params: { body: "x" }, as: :json },
        -> { post "#{path}/#{foreign.number}/csat", params: { score: 5 }, as: :json } ].each do |request|
        request.call
        expect(response).to have_http_status(:not_found)
      end
    end

    it "forbids staff" do
      sign_in_as(agent)

      get base
      expect(response).to have_http_status(:forbidden)
      post "#{base}/#{ticket.number}/csat", params: { score: 5 }, as: :json
      expect(response).to have_http_status(:forbidden)
    end

    it "returns 404 for another customer's ticket" do
      sign_in_as(create(:user, organization: organization))

      get "#{base}/#{ticket.number}"
      expect(response).to have_http_status(:not_found)
      post "#{base}/#{ticket.number}/messages", params: { body: "x" }, as: :json
      expect(response).to have_http_status(:not_found)
      post "#{base}/#{ticket.number}/csat", params: { score: 5 }, as: :json
      expect(response).to have_http_status(:not_found)
    end
  end

  describe "listing and showing" do
    it "lists only the customer's tickets" do
      ticket
      create(:ticket, organization: organization)
      sign_in_as(customer)

      get base

      expect(json["tickets"].pluck("number")).to eq([ ticket.number ])
      expect(json["meta"]).to include("count" => 1, "page" => 1)
      expect(json["tickets"].first.keys).not_to include("team", "tags", "sla")
    end

    it "shows the ticket with public messages only" do
      create(:ticket_message, ticket: ticket, author: customer, body: "Public question")
      create(:ticket_message, :internal, ticket: ticket, author: agent, body: "Secret note")
      sign_in_as(customer)

      get "#{base}/#{ticket.number}"

      expect(json.dig("ticket", "description")).to eq(ticket.description)
      expect(json["messages"].pluck("body")).to eq([ "Public question" ])
      expect(response.body).not_to include("Secret note")
      expect(json["ticket"].keys).not_to include("sla", "first_responded_at")
    end
  end

  describe "creating and replying" do
    it "opens a ticket for the signed-in customer, ignoring staff fields" do
      sign_in_as(customer)

      post base, params: { subject: "Broken", description: "Help", priority: "high",
                           assignee_id: agent.id, status: "solved", channel: "phone" }, as: :json

      expect(response).to have_http_status(:created)
      expect(Ticket.last).to have_attributes(requester_id: customer.id, assignee_id: nil, status: "new",
                                             channel: "web", priority: "high")
    end

    it "requires a description, on the portal and on the staff endpoint" do
      [ [ customer, base ], [ agent, "/api/v1/tickets" ] ].each do |user, path|
        reset!
        sign_in_as(user)
        params = { subject: "Broken", requester_id: (customer.id if user.staff?) }.compact

        [ params, params.merge(description: nil), params.merge(description: "  ") ].each do |body|
          post path, params: body, as: :json
          expect(response).to have_http_status(:unprocessable_content), "#{path} #{body}"
          expect(json["errors"]).to eq([ "Description can't be blank" ])
        end
      end
      expect(Ticket.count).to eq(0)
    end

    it "rejects urgent priority and another organization's category" do
      sign_in_as(customer)

      post base, params: { subject: "Broken", priority: "urgent" }, as: :json
      expect(response).to have_http_status(:unprocessable_content)
      post base, params: { subject: "Broken", category_id: create(:category).id }, as: :json
      expect(response).to have_http_status(:not_found)
    end

    it "replies publicly, ignoring internal and status, with attachments" do
      ticket.update!(status: "solved")
      sign_in_as(customer)
      file = Rack::Test::UploadedFile.new(StringIO.new("log"), "text/plain", original_filename: "a.log")

      post "#{base}/#{ticket.number}/messages",
           params: { body: "Still broken", internal: "true", status: "closed", attachments: [ file ] }

      expect(response).to have_http_status(:created)
      expect(json.dig("message", "internal")).to be(false)
      expect(json.dig("message", "attachments").pluck("filename")).to eq([ "a.log" ])
      expect(ticket.reload.status).to eq("open")
    end

    it "rejects signed ids as attachments and replies on closed tickets" do
      blob = ActiveStorage::Blob.create_and_upload!(io: StringIO.new("x"), filename: "x.txt")
      sign_in_as(customer)

      post "#{base}/#{ticket.number}/messages", params: { body: "Hi", attachments: [ blob.signed_id ] }, as: :json
      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to eq([ "Attachments must be uploaded files" ])

      ticket.update!(status: "closed")
      post "#{base}/#{ticket.number}/messages", params: { body: "Hi" }, as: :json
      expect(response).to have_http_status(:forbidden)
    end
  end

  describe "CSAT" do
    let(:path) { "#{base}/#{ticket.number}/csat" }

    before { sign_in_as(customer) }

    it "needs a solved or closed ticket" do
      post path, params: { score: 5 }, as: :json

      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to eq([ "Ticket must be solved to rate" ])
      expect(ticket.reload.csat_score).to be_nil
    end

    it "records the rating once, with an event, hooks and a broadcast" do
      ticket.update!(status: "solved")
      hooked = []
      TicketUpdater.hooks << ->(_ticket, events, actor) { hooked << [ events.map(&:action), actor ] }

      expect { post path, params: { score: 4, comment: "Quick" }, as: :json }
        .to have_broadcasted_to("ticket:#{ticket.id}:public")

      expect(response).to have_http_status(:created)
      expect(json["ticket"]).to include("csat_score" => 4, "csat_comment" => "Quick")
      expect(ticket.events.where(action: "csat_submitted").sole).to have_attributes(actor: customer, data: { "score" => 4 })
      expect(hooked).to eq([ [ [ "csat_submitted" ], customer ] ])

      post path, params: { score: 1 }, as: :json
      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to eq([ "Ticket has already been rated" ])
      expect(ticket.reload.csat_score).to eq(4)
    end

    it "accepts closed tickets" do
      ticket.update!(status: "closed")

      post path, params: { score: 1 }, as: :json

      expect(response).to have_http_status(:created)
    end

    it "validates the score and comment" do
      ticket.update!(status: "solved")

      [ nil, 0, 6, 4.5, "abc", true ].each do |score|
        post path, params: { score: score }, as: :json
        expect(response).to have_http_status(:unprocessable_content), score.inspect
        expect(json["errors"]).to eq([ "Score must be a whole number from 1 to 5" ])
      end
      post path, params: { score: 5, comment: "a" * 1001 }, as: :json
      expect(json["errors"]).to eq([ "Comment is too long (maximum is 1000 characters)" ])
      expect(ticket.reload.csat_score).to be_nil
    end
  end
end
