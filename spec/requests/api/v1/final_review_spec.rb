require "rails_helper"

# Bounds on what strangers can write or spend on a public deployment.
RSpec.describe "Public deployment limits", type: :request do
  let(:organization) { create(:organization) }
  let(:agent) { create(:user, :agent, organization: organization) }
  let(:customer) { create(:user, organization: organization) }
  let(:ticket) { create(:ticket, :open, organization: organization, requester: customer) }
  let(:long) { "a" * 20_001 }

  # Every controller shares one (null) store, so only the limit under test counts:
  # otherwise signing in many times would trip the sign-in limit first.
  def counting_rate_limits(scope)
    store = ActiveSupport::Cache::MemoryStore.new
    allow(Api::V1::BaseController.cache_store).to receive(:increment) do |key, *args, **options|
      key.start_with?("rate-limit:#{scope}") ? store.increment(key, *args, **options) : 0
    end
  end

  describe "text length" do
    before { sign_in_as(agent) }

    it "caps descriptions, replies and canned responses at 20,000 characters" do
      post "/api/v1/tickets", params: { subject: "Long", description: long, requester_id: customer.id }, as: :json
      expect(json["errors"]).to eq([ "Description is too long (maximum is 20000 characters)" ])

      post "/api/v1/tickets/#{ticket.number}/messages", params: { body: long }, as: :json
      expect(json["errors"]).to eq([ "Body is too long (maximum is 20000 characters)" ])

      post "/api/v1/canned_responses", params: { title: "Long", body: long }, as: :json
      expect(json["errors"]).to eq([ "Body is too long (maximum is 20000 characters)" ])
    end

    it "keeps a ticket with many large, varied messages saving and searchable" do
      author = agent
      12.times do |message|
        body = Array.new(1_800) { |word| "zq#{message}x#{word}é" }.join(" ").first(20_000)
        TicketUpdater.new(ticket, actor: author).add_message(body: body)
      end

      expect(ticket.reload.messages.count).to eq(12)
      expect(organization.tickets.search("zq11x1")).to include(ticket)
    end
  end

  it "rate limits ticket creation per user across the staff and portal endpoints" do
    counting_rate_limits("tickets")
    sign_in_as(customer)
    10.times { post "/api/v1/tickets", params: { subject: "Hi", description: "There" }, as: :json }
    expect(response).to have_http_status(:created)

    post "/api/v1/portal/#{organization.slug}/tickets", params: { subject: "Hi", description: "There" }, as: :json

    expect(response).to have_http_status(:too_many_requests)
    expect(json).to eq("error" => "rate_limited")
  end

  describe "workspace sign-ups" do
    let(:params) { { organization_name: "New Co", name: "A", email: "a@new.test", password: "password123" } }

    it "can be switched off, which the public config says" do
      stub_const("ENV", ENV.to_h.merge("ALLOW_SIGNUPS" => "false"))

      get "/api/v1/config"
      expect(json["signups_enabled"]).to be(false)

      expect { post "/api/v1/registrations", params: params, as: :json }.not_to change(Organization, :count)
      expect(response).to have_http_status(:forbidden)
      expect(json).to eq("error" => "signups_disabled")

      post "/api/v1/portal/#{organization.slug}/registrations", params: params.except(:organization_name), as: :json
      expect(response).to have_http_status(:created)
    end

    it "are on outside production unless switched off" do
      get "/api/v1/config"

      expect(json["signups_enabled"]).to be(true)
    end
  end

  describe "a sandbox's portal" do
    let(:sandbox) { create(:organization, sandbox: true) }
    let(:params) { { name: "Stranger", email: "s@example.com", password: "password123" } }
    let(:path) { "/api/v1/portal/#{sandbox.slug}/registrations" }

    it "does not take sign-ups from strangers, or from another organization's users" do
      post path, params: params, as: :json
      expect(response).to have_http_status(:not_found)

      sign_in_as(agent)
      post path, params: params, as: :json
      expect(response).to have_http_status(:not_found)
      expect(sandbox.users).to be_empty
    end

    it "takes one from someone signed in to that sandbox" do
      sign_in_as(create(:user, :admin, organization: sandbox))

      post path, params: params, as: :json

      expect(response).to have_http_status(:created)
    end
  end

  it "serves attachments sandboxed" do
    message = create(:ticket_message, ticket: ticket, author: customer)
    message.attachments.attach(io: StringIO.new("hi"), filename: "a.txt", content_type: "text/plain")
    sign_in_as(customer)

    get "/api/v1/attachments/#{message.attachments.sole.id}"

    expect(response.headers["Content-Security-Policy"]).to eq("sandbox")
  end

  describe "AI cost" do
    let(:client) { instance_double(AiAssistant, summarize: "Summary") }

    before do
      stub_const("ENV", ENV.to_h.merge("ANTHROPIC_API_KEY" => "test-key"))
      allow(AiAssistant).to receive(:new).and_return(client)
      counting_rate_limits("api/v1/ai")
    end

    def summarize_as(user, target, ip:)
      reset!
      sign_in_as(user)
      post "/api/v1/tickets/#{target.number}/ai/summary", headers: { "X-Forwarded-For" => ip }
    end

    def fresh_ticket(org = create(:organization))
      create(:ticket, organization: org, requester: create(:user, organization: org))
    end

    it "is limited per client IP, whoever is signed in" do
      30.times do
        target = fresh_ticket
        summarize_as(create(:user, :agent, organization: target.organization), target, ip: "203.0.113.5")
      end
      expect(response).to have_http_status(:ok)

      summarize_as(agent, ticket, ip: "203.0.113.5")

      expect(response).to have_http_status(:too_many_requests)
    end

    it "is limited per organization, whoever asks from wherever" do
      60.times { |i| summarize_as(create(:user, :agent, organization: organization), ticket, ip: "203.0.113.#{i + 1}") }
      expect(response).to have_http_status(:ok)

      summarize_as(agent, ticket, ip: "198.51.100.1")

      expect(response).to have_http_status(:too_many_requests)
    end

    it "refuses an oversized triage request" do
      sign_in_as(agent)

      post "/api/v1/ai/triage", params: { subject: "Hi", description: long }, as: :json

      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to eq([ "Description is too long (maximum is 20000 characters)" ])
    end

    it "waits 15 seconds for Claude and does not retry" do
      expect(AiAssistant::TIMEOUT).to eq(15)
      expect(AiAssistant::MAX_RETRIES).to eq(0)
    end
  end
end
