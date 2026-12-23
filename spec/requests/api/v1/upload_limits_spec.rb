require "rails_helper"

# Attachments live in the database, so what a demo visitor can write is bounded.
RSpec.describe "Upload limits", type: :request do
  let(:organization) { create(:organization, sandbox: true) }
  let(:customer) { create(:user, organization: organization) }
  let(:ticket) { create(:ticket, :open, organization: organization, requester: customer) }

  def upload(bytes)
    Rack::Test::UploadedFile.new(StringIO.new("a" * bytes), "text/plain", true, original_filename: "notes.txt")
  end

  def reply(bytes, to: ticket, path: "/api/v1/tickets/#{to.number}/messages")
    post path, params: { body: "See attached", attachments: [ upload(bytes) ] }
  end

  describe "a sandbox's attachment budget" do
    before do
      stub_const("ENV", ENV.to_h.merge("DEMO_SANDBOX_ATTACHMENT_BYTES" => 100.kilobytes.to_s))
      sign_in_as(customer)
    end

    it "counts every upload in the organization, on both reply endpoints" do
      other = create(:ticket, :open, organization: organization, requester: customer)
      reply 60.kilobytes
      expect(response).to have_http_status(:created)

      reply 60.kilobytes, to: other, path: "/api/v1/portal/#{organization.slug}/tickets/#{other.number}/messages"

      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to eq([ "This demo workspace has reached its 100 KB attachment limit" ])
      expect(ActiveStorage::Blob.count).to eq(1)

      reply 30.kilobytes
      expect(response).to have_http_status(:created)
    end

    it "leaves messages without files alone" do
      reply 100.kilobytes
      post "/api/v1/tickets/#{ticket.number}/messages", params: { body: "No files" }

      expect(response).to have_http_status(:created)
    end

    it "does not apply to a real organization" do
      organization.update!(sandbox: false)

      reply 150.kilobytes

      expect(response).to have_http_status(:created)
    end
  end

  it "defaults to 20 MB per sandbox" do
    expect(TicketMessage.sandbox_attachment_budget).to eq(20.megabytes)
  end

  it "also caps what all sandboxes hold together" do
    stub_const("ENV", ENV.to_h.merge("DEMO_ATTACHMENT_BYTES" => 100.kilobytes.to_s))
    sign_in_as(customer)
    reply 60.kilobytes
    reset!
    neighbour = create(:user, organization: create(:organization, sandbox: true))
    sign_in_as(neighbour)

    reply 60.kilobytes, to: create(:ticket, :open, organization: neighbour.organization, requester: neighbour)

    expect(response).to have_http_status(:unprocessable_content)
    expect(json["errors"]).to eq([ "The demo's shared attachment storage is full. Please try again later." ])
  end

  it "rate limits replies per user across both endpoints" do
    store = ActiveSupport::Cache::MemoryStore.new
    [ Api::V1::TicketMessagesController, Api::V1::Portal::MessagesController ].each do |controller|
      allow(controller.cache_store).to receive(:increment) { |*args, **options| store.increment(*args, **options) }
    end
    sign_in_as(customer)
    30.times { post "/api/v1/tickets/#{ticket.number}/messages", params: { body: "Again" } }
    expect(response).to have_http_status(:created)

    post "/api/v1/portal/#{organization.slug}/tickets/#{ticket.number}/messages", params: { body: "Again" }

    expect(response).to have_http_status(:too_many_requests)
    expect(json).to eq("error" => "rate_limited")
  end
end
