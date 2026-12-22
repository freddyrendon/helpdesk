require "rails_helper"

RSpec.describe "Users", type: :request do
  let(:organization) { create(:organization) }
  let!(:admin) { create(:user, :admin, organization: organization) }
  let!(:agent) { create(:user, :agent, organization: organization) }
  let!(:outsider) { create(:user, :agent) }

  describe "cross-organization access" do
    it "returns 404, not 403, for a user in another organization, whatever the role" do
      [ admin, create(:user, :lead, organization: organization), agent,
        create(:user, organization: organization) ].each do |viewer|
        reset!
        sign_in_as(viewer)

        get "/api/v1/users/#{outsider.id}"

        expect(response).to have_http_status(:not_found)
        expect(json).to eq("error" => "not_found")
      end
    end

    it "returns 404 when changing or deactivating them" do
      sign_in_as(admin)

      patch "/api/v1/users/#{outsider.id}", params: { role: "admin" }, as: :json
      expect(response).to have_http_status(:not_found)

      patch "/api/v1/users/#{outsider.id}/deactivate"
      expect(response).to have_http_status(:not_found)

      expect(outsider.reload).to have_attributes(role: "agent", active: true)
    end

    it "leaves them out of the list" do
      sign_in_as(admin)

      get "/api/v1/users"

      expect(json["users"].pluck("id")).to contain_exactly(admin.id, agent.id)
    end
  end

  describe "reading" do
    it "lets a lead list and show users" do
      sign_in_as(create(:user, :lead, organization: organization))

      get "/api/v1/users"
      expect(response).to have_http_status(:ok)

      get "/api/v1/users/#{agent.id}"
      expect(json.dig("user", "email")).to eq(agent.email)
    end

    it "forbids agents" do
      sign_in_as(agent)

      get "/api/v1/users"
      expect(response).to have_http_status(:forbidden)

      get "/api/v1/users/#{admin.id}"
      expect(response).to have_http_status(:forbidden)
      expect(json).to eq("error" => "forbidden")
    end
  end

  describe "writing" do
    let(:new_user) { { name: "Sam Lee", email: "sam@example.com", password: "password123", role: "agent" } }

    it "forbids an agent from updating a user" do
      sign_in_as(agent)

      patch "/api/v1/users/#{admin.id}", params: { role: "agent" }, as: :json

      expect(response).to have_http_status(:forbidden)
      expect(admin.reload.role).to eq("admin")
    end

    it "forbids a lead from creating, updating or deactivating" do
      sign_in_as(create(:user, :lead, organization: organization))

      post "/api/v1/users", params: new_user, as: :json
      expect(response).to have_http_status(:forbidden)

      patch "/api/v1/users/#{agent.id}", params: { role: "admin" }, as: :json
      expect(response).to have_http_status(:forbidden)

      patch "/api/v1/users/#{agent.id}/deactivate"
      expect(response).to have_http_status(:forbidden)
    end

    it "lets an admin create a user in their own organization only" do
      sign_in_as(admin)

      post "/api/v1/users", params: new_user.merge(organization_id: outsider.organization_id), as: :json

      expect(response).to have_http_status(:created)
      expect(User.find(json.dig("user", "id")).organization).to eq(organization)
    end

    it "lets an admin change a role and title without moving the user" do
      sign_in_as(admin)

      patch "/api/v1/users/#{agent.id}",
            params: { role: "lead", title: "Team lead", organization_id: outsider.organization_id }, as: :json

      expect(response).to have_http_status(:ok)
      expect(agent.reload).to have_attributes(role: "lead", title: "Team lead", organization: organization)
    end

    it "returns 422 for an unknown role" do
      sign_in_as(admin)

      patch "/api/v1/users/#{agent.id}", params: { role: "owner" }, as: :json

      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to include("Role is not included in the list")
    end

    it "stops the last admin from demoting themself" do
      sign_in_as(admin)

      patch "/api/v1/users/#{admin.id}", params: { role: "agent" }, as: :json

      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to eq([ "Organization needs at least one admin" ])
      expect(admin.reload.role).to eq("admin")
    end

    it "stops the last admin from deactivating themself" do
      create(:user, :admin, :inactive, organization: organization)
      sign_in_as(admin)

      patch "/api/v1/users/#{admin.id}/deactivate"

      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to eq([ "Organization needs at least one admin" ])
      expect(admin.reload).to be_active
    end

    it "lets an admin step down when another admin remains" do
      create(:user, :admin, organization: organization)
      sign_in_as(admin)

      patch "/api/v1/users/#{admin.id}", params: { role: "agent" }, as: :json

      expect(response).to have_http_status(:ok)
    end

    it "deactivates a user and ends their sessions" do
      agent.sessions.create!
      sign_in_as(admin)

      patch "/api/v1/users/#{agent.id}/deactivate"

      expect(response).to have_http_status(:ok)
      expect(json.dig("user", "active")).to be(false)
      expect(agent.sessions.count).to eq(0)
    end
  end
end
