require "rails_helper"

RSpec.describe "Sessions", type: :request do
  let!(:user) { create(:user, :agent, email: "dana@example.com") }

  def sign_in(email: user.email, password: "password123")
    post "/api/v1/session", params: { email: email, password: password }, as: :json
  end

  def set_cookie_for(name)
    Array(response.headers["set-cookie"]).join("\n").lines.find { |line| line.start_with?("#{name}=") }.to_s.downcase
  end

  describe "POST /api/v1/session" do
    it "signs in with the correct password and sets an httponly, lax session cookie" do
      sign_in

      expect(response).to have_http_status(:ok)
      expect(json.dig("user", "email")).to eq("dana@example.com")
      expect(json.dig("organization", "slug")).to eq(user.organization.slug)
      expect(set_cookie_for("session_id")).to include("httponly", "samesite=lax")
      expect(set_cookie_for("session_id")).not_to include("secure")
      expect(user.sessions.count).to eq(1)
    end

    it "marks the session cookie secure in production" do
      allow(Rails.env).to receive(:production?).and_return(true)
      https!

      sign_in

      expect(set_cookie_for("session_id")).to include("secure")
    end

    it "matches email case-insensitively" do
      sign_in(email: " DANA@Example.com ")

      expect(response).to have_http_status(:ok)
    end

    it "rejects a wrong password with 401" do
      sign_in(password: "nope-nope")

      expect(response).to have_http_status(:unauthorized)
      expect(json).to eq("error" => "invalid_credentials")
      expect(Session.count).to eq(0)
    end

    it "rejects a deactivated user with 401" do
      user.update!(active: false)

      sign_in

      expect(response).to have_http_status(:unauthorized)
      expect(Session.count).to eq(0)
    end

    it "rejects missing credentials with 401" do
      post "/api/v1/session", params: {}, as: :json

      expect(response).to have_http_status(:unauthorized)
    end
  end

  it "rate limits repeated sign-in attempts" do
    allow(Api::V1::SessionsController.cache_store).to receive(:increment).and_return(11)

    sign_in

    expect(response).to have_http_status(:too_many_requests)
    expect(json).to eq("error" => "rate_limited")
  end

  describe "replacing a session" do
    it "stops the old cookie authenticating after a fresh sign-in" do
      sign_in
      old_cookie = cookies["session_id"]

      sign_in

      expect(user.sessions.count).to eq(1)
      cookies["session_id"] = old_cookie
      get "/api/v1/me"
      expect(response).to have_http_status(:unauthorized)
    end

    it "closes the sockets of the user whose session it replaces" do
      sign_in
      other = create(:user, :agent, organization: user.organization, email: "other@example.com")

      expect { sign_in(email: other.email) }.to have_broadcasted_to("action_cable/#{user.to_gid_param}")
      expect(response).to have_http_status(:ok)
    end

    it "still signs in when closing the old sockets fails" do
      sign_in
      allow_any_instance_of(User).to receive(:disconnect_cable).and_raise(RuntimeError, "cable down")

      sign_in

      expect(response).to have_http_status(:ok)
      expect(user.sessions.count).to eq(1)
    end

    it "does the same when the visitor registers a new account" do
      sign_in

      post "/api/v1/registrations", params: { organization_name: "Next", name: "N", email: "n@example.com",
                                              password: "password123" }, as: :json

      expect(user.sessions.count).to eq(0)
    end

    it "keeps the current session when the new sign-in fails" do
      sign_in
      sign_in(password: "wrong-password")

      expect(user.sessions.count).to eq(1)
    end
  end

  describe "a deactivated user" do
    before { sign_in }

    it "is refused on the next request with the old cookie" do
      user.update!(active: false)

      get "/api/v1/me"

      expect(response).to have_http_status(:unauthorized)
    end

    it "is refused even if the session row survived" do
      user.update_column(:active, false)

      get "/api/v1/me"

      expect(response).to have_http_status(:unauthorized)
      expect(json).to eq("error" => "session_expired")
    end
  end

  describe "template organizations" do
    it "cannot be signed in to, and do not reveal that the password was right" do
      user.organization.update!(template: true)

      sign_in

      expect(response).to have_http_status(:unauthorized)
      expect(json).to eq("error" => "invalid_credentials")
      expect(Session.count).to eq(0)
    end
  end

  describe "DELETE /api/v1/session" do
    it "destroys the session and signs the visitor out" do
      sign_in

      delete "/api/v1/session"

      expect(response).to have_http_status(:no_content)
      expect(Session.count).to eq(0)
      get "/api/v1/me"
      expect(json).to eq("error" => "unauthenticated")
    end
  end

  describe "401 responses" do
    it "says unauthenticated without a session cookie" do
      get "/api/v1/me"

      expect(response).to have_http_status(:unauthorized)
      expect(json).to eq("error" => "unauthenticated")
    end

    it "says session_expired when the Session row is gone, and drops the cookie" do
      sign_in
      Session.delete_all

      get "/api/v1/me"

      expect(response).to have_http_status(:unauthorized)
      expect(json).to eq("error" => "session_expired")

      get "/api/v1/me"
      expect(json).to eq("error" => "unauthenticated")
    end

    it "says session_expired when the organization was deleted" do
      sign_in
      user.organization.destroy!

      get "/api/v1/me"

      expect(response).to have_http_status(:unauthorized)
      expect(json).to eq("error" => "session_expired")
    end

    it "lets a visitor with a dead session sign in again" do
      sign_in
      Session.delete_all

      sign_in

      expect(response).to have_http_status(:ok)
    end
  end

  describe "organization activity" do
    it "touches last_active_at at most once per minute" do
      freeze_time
      sign_in
      organization = user.organization

      organization.update_column(:last_active_at, 30.seconds.ago)
      expect { get "/api/v1/me" }.not_to change { organization.reload.last_active_at }

      organization.update_column(:last_active_at, 2.minutes.ago)
      get "/api/v1/me"
      expect(organization.reload.last_active_at).to eq(Time.current)
    end
  end

  describe "CSRF protection" do
    around { |example| with_forgery_protection { example.run } }

    def csrf_headers
      { "X-CSRF-Token" => cookies["CSRF-TOKEN"] }
    end

    it "rejects a POST without the token" do
      post "/api/v1/session", params: { email: user.email, password: "password123" }, as: :json

      expect(response).to have_http_status(:unprocessable_content)
      expect(json).to eq("error" => "invalid_csrf_token")
      expect(Session.count).to eq(0)
    end

    it "supports the SPA flow: GET /config, sign in, then act with the rotated token" do
      get "/api/v1/config"
      expect(set_cookie_for("CSRF-TOKEN")).to include("samesite=lax")
      expect(set_cookie_for("CSRF-TOKEN")).not_to include("httponly")

      post "/api/v1/session", params: { email: user.email, password: "password123" },
                              headers: csrf_headers, as: :json
      expect(response).to have_http_status(:ok)

      delete "/api/v1/session"
      expect(response).to have_http_status(:unprocessable_content)

      delete "/api/v1/session", headers: csrf_headers
      expect(response).to have_http_status(:no_content)
    end

    it "rejects a POST from a foreign origin even with a valid token" do
      get "/api/v1/config"

      post "/api/v1/session", params: { email: user.email, password: "password123" },
                              headers: csrf_headers.merge("Origin" => "https://evil.example"), as: :json

      expect(response).to have_http_status(:unprocessable_content)
    end

    it "rejects a token that belongs to another visitor" do
      get "/api/v1/config"
      foreign = cookies["CSRF-TOKEN"]
      reset!
      get "/api/v1/config"

      post "/api/v1/session", params: { email: user.email, password: "password123" },
                              headers: { "X-CSRF-Token" => foreign }, as: :json

      expect(response).to have_http_status(:unprocessable_content)
    end
  end

  describe "GET /api/v1/config" do
    it "reports demo mode and whether AI is available, without signing in" do
      create(:organization, template: true)
      stub_const("ENV", ENV.to_h.except("ANTHROPIC_API_KEY"))
      get "/api/v1/config"
      expect(json).to eq("ai_enabled" => false, "demo_enabled" => true, "signups_enabled" => true)

      stub_const("ENV", ENV.to_h.merge("ANTHROPIC_API_KEY" => "test-key"))
      get "/api/v1/config"
      expect(json).to eq("ai_enabled" => true, "demo_enabled" => true, "signups_enabled" => true)
    end
  end

  describe "GET /api/v1/me" do
    def abilities_for(role)
      reset!
      sign_in_as(create(:user, role: role))
      get "/api/v1/me"
      json["abilities"]
    end

    def abilities(manage_settings:, others:)
      { "manage_settings" => manage_settings, "view_settings" => others, "publish_kb" => others,
        "view_org_analytics" => others, "bulk_assign_any" => others, "manage_shared_views" => others }
    end

    it "returns the user, organization and abilities for a lead" do
      lead = create(:user, :lead)
      sign_in_as(lead)

      get "/api/v1/me"

      expect(json["user"]).to include("id" => lead.id, "name" => lead.name, "email" => lead.email,
                                      "role" => "lead", "active" => true, "title" => nil)
      expect(json["user"]).to include("avatar_color")
      expect(json["user"]).not_to include("password_digest")
      expect(json["organization"].keys).to contain_exactly("id", "name", "slug", "brand_color", "time_zone", "sandbox")
      expect(json["abilities"]).to eq(abilities(manage_settings: false, others: true))
    end

    it "follows the role matrix for the other roles" do
      expect(abilities_for("admin")).to eq(abilities(manage_settings: true, others: true))
      expect(abilities_for("agent")).to eq(abilities(manage_settings: false, others: false))
      expect(abilities_for("customer")).to eq(abilities(manage_settings: false, others: false))
    end
  end
end
