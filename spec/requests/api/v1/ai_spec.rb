require "rails_helper"

RSpec.describe "AI assist", type: :request do
  let(:organization) { create(:organization) }
  let(:agent) { create(:user, :agent, organization: organization) }
  let(:customer) { create(:user, organization: organization) }
  let(:ticket) { create(:ticket, organization: organization, requester: customer) }
  let(:client) { FakeAnthropic.new }
  let(:api_key) { "test-key" }

  let(:summary_path) { "/api/v1/tickets/#{ticket.number}/ai/summary" }
  let(:suggest_path) { "/api/v1/tickets/#{ticket.number}/ai/suggest_reply" }

  before do
    stub_const("ENV", ENV.to_h.merge("ANTHROPIC_API_KEY" => api_key))
    allow(AiAssistant).to receive(:client).and_return(client)
  end

  def triage(params = { subject: "Charged twice", description: "Two charges." })
    post "/api/v1/ai/triage", params: params, as: :json
  end

  def all_three
    [ -> { post summary_path }, -> { post suggest_path }, -> { triage } ]
  end

  context "without an API key" do
    let(:api_key) { "" }

    it "returns 404 from every endpoint without calling Claude" do
      sign_in_as(agent)

      all_three.each do |request|
        request.call
        expect(response).to have_http_status(:not_found)
        expect(json).to eq("error" => "not_found")
      end
      expect(client.requests).to be_empty
    end
  end

  it "requires signing in" do
    post summary_path

    expect(response).to have_http_status(:unauthorized)
  end

  it "forbids customers, even on their own ticket" do
    sign_in_as(customer)

    all_three.each do |request|
      request.call
      expect(response).to have_http_status(:forbidden)
    end
    expect(client.requests).to be_empty
  end

  it "returns 404 for another organization's ticket" do
    sign_in_as(create(:user, :agent))

    post summary_path
    expect(response).to have_http_status(:not_found)
    post suggest_path
    expect(response).to have_http_status(:not_found)
    expect(client.requests).to be_empty
  end

  it "returns a summary" do
    client.reply = "Customer cannot print."
    sign_in_as(agent)

    post summary_path

    expect(response).to have_http_status(:ok)
    expect(json).to eq("summary" => "Customer cannot print.")
  end

  it "returns a suggested reply without saving it" do
    client.reply = "Hi, please restart the printer."
    sign_in_as(agent)

    expect { post suggest_path }.not_to change(TicketMessage, :count)

    expect(response).to have_http_status(:ok)
    expect(json).to eq("body" => "Hi, please restart the printer.")
  end

  it "triages with this organization's categories only" do
    category = create(:category, organization: organization)
    create(:category) # in another organization
    client.reply = { category_id: category.id, priority: "urgent", confidence: 0.8 }.to_json
    sign_in_as(agent)

    triage

    expect(response).to have_http_status(:ok)
    expect(json).to eq("category_id" => category.id, "priority" => "urgent", "confidence" => 0.8)
    expect(client.sent["categories"].pluck("id")).to eq([ category.id ])
  end

  it "requires a subject and description to triage" do
    sign_in_as(agent)

    triage(subject: " ")

    expect(response).to have_http_status(:unprocessable_content)
    expect(json).to eq("errors" => [ "Subject can't be blank", "Description can't be blank" ])
    expect(client.requests).to be_empty
  end

  it "answers 502 without details when the API fails" do
    client.reply = Anthropic::Errors::APIConnectionError.new(url: URI("https://api.anthropic.com"),
                                                            message: "secret detail")
    sign_in_as(agent)

    all_three.each do |request|
      request.call
      expect(response).to have_http_status(:bad_gateway)
      expect(json).to eq("error" => "ai_unavailable")
    end
  end

  it "allows 20 calls per user per hour across the endpoints" do
    store = ActiveSupport::Cache::MemoryStore.new
    allow(Api::V1::AiController.cache_store).to receive(:increment) { |*args, **options| store.increment(*args, **options) }
    sign_in_as(agent)

    20.times do |i|
      all_three[i % 3].call
      expect(response).to have_http_status(:ok)
    end
    post summary_path
    expect(response).to have_http_status(:too_many_requests)
    expect(json).to eq("error" => "rate_limited")
    expect(client.requests.size).to eq(20)

    reset!
    sign_in_as(create(:user, :agent, organization: organization))
    post summary_path
    expect(response).to have_http_status(:ok)

    travel 61.minutes
    reset!
    sign_in_as(agent)
    post summary_path
    expect(response).to have_http_status(:ok)
  end
end
