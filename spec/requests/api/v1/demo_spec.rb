require "rails_helper"

RSpec.describe "Demo", type: :request do
  include DemoTemplateHelpers

  def start_demo(role)
    post "/api/v1/demo", params: { role: role }, as: :json
  end

  def switch_to(role)
    post "/api/v1/demo/switch", params: { role: role }, as: :json
  end

  def current_organization = Organization.find(json.dig("organization", "id"))

  describe "POST /api/v1/demo" do
    {
      "admin" => [ "Alex Morgan", "admin" ], "lead" => [ "Priya Shah", "lead" ],
      "agent" => [ "Dana Kim", "agent" ], "customer" => [ "Maria Lopez", "customer" ]
    }.each do |persona, (name, role)|
      it "creates a sandbox and signs in as the #{persona}" do
        expect { start_demo(persona) }.to change { Organization.where(sandbox: true).count }.by(1)

        expect(response).to have_http_status(:created)
        expect(json["user"]).to include("name" => name, "role" => role)
        expect(json["organization"]).to include("name" => "Acme Cloud", "sandbox" => true)
        expect(json["abilities"]).to be_a(Hash)
        get "/api/v1/me"
        expect(json.dig("user", "name")).to eq(name)
      end
    end

    it "reuses the visitor's live sandbox" do
      start_demo("agent")
      organization_id = json.dig("organization", "id")

      expect { start_demo("admin") }.not_to change(Organization, :count)

      expect(response).to have_http_status(:ok)
      expect(json.dig("organization", "id")).to eq(organization_id)
      expect(json.dig("user", "name")).to eq("Alex Morgan")
    end

    it "makes a new sandbox for a visitor signed in to a real organization" do
      user = create(:user, :agent)
      sign_in_as(user)

      start_demo("agent")

      expect(response).to have_http_status(:created)
      expect(current_organization).to have_attributes(sandbox: true)
      expect(user.sessions.count).to eq(0)
    end

    it "makes a new sandbox when the visitor's sandbox has gone stale" do
      start_demo("agent")
      current_organization.update_column(:last_active_at, 25.hours.ago)
      stale_id = json.dig("organization", "id")

      start_demo("agent")

      expect(response).to have_http_status(:created)
      expect(json.dig("organization", "id")).not_to eq(stale_id)
    end

    it "rejects an unknown role" do
      expect { start_demo("owner") }.not_to change(Organization, :count)

      expect(response).to have_http_status(:unprocessable_content)
      expect(json).to eq("errors" => [ "Role must be one of admin, lead, agent, customer" ])
    end

    it "starts a fresh sandbox when the visitor's persona was deactivated in theirs" do
      start_demo("agent")
      old = current_organization
      old.users.find_by!(demo_persona: "lead").update_column(:active, false)

      start_demo("lead")

      expect(response).to have_http_status(:created)
      expect(json.dig("organization", "id")).not_to eq(old.id)
      expect(json.dig("user", "name")).to eq("Priya Shah")
    end

    it "makes room at the sandbox cap by purging the longest-idle sandbox" do
      idle = SandboxCloner.call(template: template)
      idle.update_column(:last_active_at, 2.hours.ago)
      stub_const("ENV", ENV.to_h.merge("DEMO_MAX_SANDBOXES" => "1"))

      start_demo("agent")

      expect(response).to have_http_status(:created)
      expect(Organization.exists?(idle.id)).to be(false)
    end

    it "answers 503 demo_busy at the cap when every sandbox is in use" do
      SandboxCloner.call(template: template)
      stub_const("ENV", ENV.to_h.merge("DEMO_MAX_SANDBOXES" => "1"))

      expect { start_demo("agent") }.not_to change(Organization, :count)

      expect(response).to have_http_status(:service_unavailable)
      expect(json).to eq("error" => "demo_busy")
    end

    it "rate limits sandbox creation" do
      allow(Api::V1::DemoController.cache_store).to receive(:increment).and_return(11)

      expect { start_demo("agent") }.not_to change(Organization, :count)

      expect(response).to have_http_status(:too_many_requests)
      expect(json).to eq("error" => "rate_limited")
    end

    it "does not count going back into the visitor's own sandbox" do
      start_demo("agent")
      allow(Api::V1::DemoController.cache_store).to receive(:increment).and_return(11)

      start_demo("admin")

      expect(response).to have_http_status(:ok)
    end
  end

  describe "POST /api/v1/demo/switch" do
    before { start_demo("agent") }

    it "switches persona and keeps the organization" do
      organization_id = json.dig("organization", "id")

      expect { switch_to("customer") }.not_to change(Organization, :count)

      expect(response).to have_http_status(:ok)
      expect(json.dig("organization", "id")).to eq(organization_id)
      expect(json.dig("user", "name")).to eq("Maria Lopez")
      get "/api/v1/me"
      expect(json.dig("user", "role")).to eq("customer")
    end

    it "ends the previous persona's session and closes its sockets" do
      dana = current_organization.users.find_by!(demo_persona: "agent")

      expect { switch_to("admin") }.to have_broadcasted_to("action_cable/#{dana.to_gid_param}")

      expect(dana.sessions.count).to eq(0)
    end

    it "is rate limited" do
      allow(Api::V1::DemoController.cache_store).to receive(:increment).and_return(31)

      switch_to("admin")

      expect(response).to have_http_status(:too_many_requests)
      expect(json).to eq("error" => "rate_limited")
    end

    it "rejects an unknown role" do
      switch_to("root")

      expect(response).to have_http_status(:unprocessable_content)
    end

    it "says so when the persona was deactivated" do
      current_organization.users.find_by!(demo_persona: "lead").update_column(:active, false)

      switch_to("lead")

      expect(response).to have_http_status(:unprocessable_content)
      expect(json).to eq("error" => "persona_unavailable")
    end

    it "is forbidden outside a sandbox" do
      sign_in_as(create(:user, :admin))

      switch_to("agent")

      expect(response).to have_http_status(:forbidden)
    end

    it "needs a session" do
      delete "/api/v1/session"

      switch_to("agent")

      expect(response).to have_http_status(:unauthorized)
    end
  end

  describe "users created inside a sandbox" do
    it "get the sandbox's email suffix, from an admin invite or a portal sign-up" do
      start_demo("admin")
      organization = current_organization
      suffix = organization.sandbox_email_suffix

      post "/api/v1/users", params: { name: "New Agent", email: "new.agent@example.com", password: "password123",
                                      role: "agent" }, as: :json
      expect(response).to have_http_status(:created)
      expect(json.dig("user", "email")).to eq("new.agent#{suffix}@example.com")

      # Only someone signed in to the sandbox may sign up there.
      post "/api/v1/portal/#{organization.slug}/registrations",
           params: { name: "Visitor", email: "visitor@example.com", password: "password123" }, as: :json
      expect(response).to have_http_status(:created)
      expect(json.dig("user", "email")).to eq("visitor#{suffix}@example.com")
    end
  end

  describe "two sandboxes (Review Focus #1)" do
    it "never shows one visitor another sandbox's tickets or files" do
      other = SandboxCloner.call(template: template)
      customer = other.users.find_by!(demo_persona: "customer")
      ticket = TicketUpdater.create(other, { subject: "Only in B", description: "B", requester: customer },
                                    actor: customer)
      message = TicketUpdater.new(ticket, actor: customer).add_message(body: "file")
      blob = ActiveStorage::Blob.create_and_upload!(io: StringIO.new("b"), filename: "b.txt", content_type: "text/plain")
      attachment = ActiveStorage::Attachment.create!(name: "attachments", record: message, blob: blob)

      start_demo("admin")
      expect(current_organization.id).not_to eq(other.id)

      get "/api/v1/tickets/#{ticket.number}"
      expect(response).to have_http_status(:not_found)
      get "/api/v1/attachments/#{attachment.id}"
      expect(response).to have_http_status(:not_found)
    end
  end

  describe "an expired sandbox (Review Focus #4)" do
    it "answers 401 session_expired once the purge job removed the visitor's sandbox" do
      start_demo("agent")
      current_organization.update_column(:last_active_at, 2.days.ago)

      SandboxPurgeJob.perform_now

      get "/api/v1/tickets"
      expect(response).to have_http_status(:unauthorized)
      expect(json).to eq("error" => "session_expired")

      start_demo("agent")
      expect(response).to have_http_status(:created)
    end
  end

  describe "GET /api/v1/config" do
    it "reports the demo enabled while a template exists" do
      get "/api/v1/config"

      expect(json["demo_enabled"]).to be(true)
    end
  end
end

RSpec.describe "Demo without a template", type: :request do
  it "answers 503 demo_unavailable" do
    post "/api/v1/demo", params: { role: "agent" }, as: :json

    expect(response).to have_http_status(:service_unavailable)
    expect(json).to eq("error" => "demo_unavailable")
  end

  it "reports the demo disabled in config" do
    get "/api/v1/config"

    expect(json["demo_enabled"]).to be(false)
  end
end
