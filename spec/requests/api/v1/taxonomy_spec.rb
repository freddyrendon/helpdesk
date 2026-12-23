require "rails_helper"

RSpec.describe "Teams, categories and tags", type: :request do
  let(:organization) { create(:organization) }
  let!(:admin) { create(:user, :admin, organization: organization) }
  let!(:lead) { create(:user, :lead, organization: organization) }
  let!(:agent) { create(:user, :agent, organization: organization) }
  let!(:customer) { create(:user, organization: organization) }

  describe "teams" do
    let!(:team) { create(:team, organization: organization, name: "Support") }
    let!(:foreign_team) { create(:team, name: "Elsewhere") }

    before { team.members << agent }

    it "lists the organization's teams with members for staff" do
      sign_in_as(agent)

      get "/api/v1/teams"

      expect(json["teams"]).to eq([ { "id" => team.id, "name" => "Support", "description" => nil,
                                      "members" => [ { "id" => agent.id, "name" => agent.name,
                                                       "avatar_color" => agent.avatar_color } ] } ])
    end

    it "forbids customers" do
      sign_in_as(customer)

      get "/api/v1/teams"

      expect(response).to have_http_status(:forbidden)
    end

    it "lets an admin create, update and delete; a lead cannot" do
      sign_in_as(lead)
      post "/api/v1/teams", params: { name: "Billing" }, as: :json
      expect(response).to have_http_status(:forbidden)

      reset!
      sign_in_as(admin)
      post "/api/v1/teams", params: { name: "Billing", member_ids: [ agent.id, lead.id ] }, as: :json
      expect(response).to have_http_status(:created)
      created = organization.teams.find(json.dig("team", "id"))
      expect(created.members).to contain_exactly(agent, lead)

      patch "/api/v1/teams/#{created.id}", params: { name: "Finance", member_ids: [ lead.id ] }, as: :json
      expect(created.reload).to have_attributes(name: "Finance", members: [ lead ])

      delete "/api/v1/teams/#{created.id}"
      expect(response).to have_http_status(:no_content)
      expect(Team.exists?(created.id)).to be(false)
    end

    it "rejects customers and other organizations' users as members" do
      sign_in_as(admin)

      post "/api/v1/teams", params: { name: "Billing", member_ids: [ customer.id ] }, as: :json
      expect(response).to have_http_status(:unprocessable_content)

      post "/api/v1/teams", params: { name: "Billing", member_ids: [ create(:user, :agent).id ] }, as: :json
      expect(response).to have_http_status(:not_found)
    end

    it "returns 404 for another organization's team" do
      sign_in_as(admin)

      patch "/api/v1/teams/#{foreign_team.id}", params: { name: "Mine" }, as: :json
      expect(response).to have_http_status(:not_found)

      delete "/api/v1/teams/#{foreign_team.id}"
      expect(response).to have_http_status(:not_found)
      expect(foreign_team.reload.name).to eq("Elsewhere")
    end

    it "rejects a duplicate name" do
      sign_in_as(admin)

      post "/api/v1/teams", params: { name: "support" }, as: :json

      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to eq([ "Name has already been taken" ])
    end
  end

  describe "categories" do
    before { organization.install_defaults! }

    it "lists categories for everyone in the organization, customers included" do
      create(:category, name: "Elsewhere")
      sign_in_as(customer)

      get "/api/v1/categories"

      expect(json["categories"].pluck("name")).to eq(%w[General Billing Technical])
      expect(json["categories"].first.keys).to match_array(%w[id name color position])
    end

    it "lets only admins write" do
      sign_in_as(lead)
      post "/api/v1/categories", params: { name: "Sales", color: "#ff0000" }, as: :json
      expect(response).to have_http_status(:forbidden)

      reset!
      sign_in_as(admin)
      post "/api/v1/categories", params: { name: "Sales", color: "#ff0000" }, as: :json
      expect(response).to have_http_status(:created)
      id = json.dig("category", "id")

      patch "/api/v1/categories/#{id}", params: { color: "#00ff00" }, as: :json
      expect(json.dig("category", "color")).to eq("#00ff00")

      patch "/api/v1/categories/#{id}", params: { color: "green" }, as: :json
      expect(response).to have_http_status(:unprocessable_content)

      delete "/api/v1/categories/#{id}"
      expect(response).to have_http_status(:no_content)
    end

    it "keeps tickets when their category is deleted" do
      category = organization.categories.first
      ticket = create(:ticket, organization: organization, category: category)
      sign_in_as(admin)

      delete "/api/v1/categories/#{category.id}"

      expect(ticket.reload.category).to be_nil
    end
  end

  describe "tags" do
    it "lists tags for staff, forbids customers" do
      create(:tag, organization: organization, name: "vip")
      create(:tag, name: "elsewhere")

      sign_in_as(agent)
      get "/api/v1/tags"
      expect(json["tags"]).to eq([ { "id" => organization.tags.first.id, "name" => "vip" } ])

      reset!
      sign_in_as(customer)
      get "/api/v1/tags"
      expect(response).to have_http_status(:forbidden)
    end

    it "lets admins manage tags, normalizing names" do
      sign_in_as(admin)

      post "/api/v1/tags", params: { name: "  Refund Request " }, as: :json
      expect(json.dig("tag", "name")).to eq("refund-request")
      id = json.dig("tag", "id")

      patch "/api/v1/tags/#{id}", params: { name: "refunds" }, as: :json
      expect(json.dig("tag", "name")).to eq("refunds")

      delete "/api/v1/tags/#{id}"
      expect(response).to have_http_status(:no_content)
    end

    it "forbids agents from managing tags" do
      sign_in_as(agent)

      post "/api/v1/tags", params: { name: "x" }, as: :json

      expect(response).to have_http_status(:forbidden)
    end
  end
end
