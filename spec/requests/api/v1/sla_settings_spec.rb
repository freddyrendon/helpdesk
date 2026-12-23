require "rails_helper"

RSpec.describe "Organization settings and SLA policies", type: :request do
  let(:organization) { create(:organization, name: "Acme", time_zone: "America/Chicago").tap(&:install_defaults!) }
  let!(:admin) { create(:user, :admin, organization: organization) }
  let!(:lead) { create(:user, :lead, organization: organization) }
  let!(:agent) { create(:user, :agent, organization: organization) }
  let!(:customer) { create(:user, organization: organization) }

  describe "GET /organization" do
    it "shows staff the settings, including business hours" do
      sign_in_as(agent)

      get "/api/v1/organization"

      expect(response).to have_http_status(:ok)
      expect(json["organization"]).to include(
        "id" => organization.id, "name" => "Acme", "slug" => organization.slug, "time_zone" => "America/Chicago",
        "business_hours" => %w[mon tue wed thu fri].index_with { [ "09:00", "17:00" ] }
          .merge("sat" => nil, "sun" => nil)
      )
    end

    it "forbids customers" do
      sign_in_as(customer)

      get "/api/v1/organization"

      expect(response).to have_http_status(:forbidden)
    end
  end

  describe "PATCH /organization" do
    let(:hours) do
      { mon: [ "08:00", "18:00" ], tue: [ "08:00", "18:00" ], wed: nil, thu: [ "08:00", "12:30" ],
        fri: [ "08:00", "18:00" ], sat: [ "10:00", "14:00" ], sun: nil }
    end

    it "lets an admin change name, brand color, time zone and business hours" do
      sign_in_as(admin)

      patch "/api/v1/organization", params: { name: "Acme Support", brand_color: "#ff5500",
                                              time_zone: "Europe/Berlin", business_hours: hours }, as: :json

      expect(response).to have_http_status(:ok)
      expect(organization.reload).to have_attributes(name: "Acme Support", brand_color: "#ff5500",
                                                     time_zone: "Europe/Berlin",
                                                     business_hours: hours.deep_stringify_keys)
      expect(json.dig("organization", "business_hours", "wed")).to be_nil
    end

    it "normalizes a Rails zone name to its IANA identifier" do
      sign_in_as(admin)

      patch "/api/v1/organization", params: { time_zone: "Central Time (US & Canada)" }, as: :json

      expect(response).to have_http_status(:ok)
      expect(json.dig("organization", "time_zone")).to eq("America/Chicago")
    end

    it "forbids leads and agents" do
      [ lead, agent ].each do |user|
        reset!
        sign_in_as(user)
        patch "/api/v1/organization", params: { name: "Taken over" }, as: :json
        expect(response).to have_http_status(:forbidden)
      end
      expect(organization.reload.name).to eq("Acme")
    end

    it "rejects malformed business hours and unknown time zones" do
      sign_in_as(admin)
      invalid = [
        { business_hours: hours.merge(funday: [ "09:00", "17:00" ]) },
        { business_hours: hours.merge(mon: [ "17:00", "09:00" ]) },
        { business_hours: hours.merge(mon: [ "9am", "5pm" ]) },
        { business_hours: hours.merge(mon: [ "09:00" ]) },
        { business_hours: hours.merge(mon: [ "24:00", "25:00" ]) },
        { business_hours: hours.merge(mon: "09:00-17:00") },
        { business_hours: %w[mon tue wed thu fri sat sun].index_with { nil } },
        { business_hours: "always" },
        { time_zone: "Mars/Olympus_Mons" },
        { brand_color: "orange" }
      ]

      invalid.each do |params|
        patch "/api/v1/organization", params: params, as: :json
        expect(response).to have_http_status(:unprocessable_content), params.inspect
      end
      expect(organization.reload.business_hours).to eq(%w[mon tue wed thu fri].index_with { [ "09:00", "17:00" ] })
    end
  end

  describe "GET /sla_policies" do
    it "lists the policies for leads and admins in priority order" do
      sign_in_as(lead)

      get "/api/v1/sla_policies"

      expect(response).to have_http_status(:ok)
      expect(json["sla_policies"].map { |policy| policy.values_at("priority", "first_response_minutes", "resolution_minutes") })
        .to eq([ [ "urgent", 60, 240 ], [ "high", 240, 1440 ], [ "normal", 480, 2880 ], [ "low", 1440, 5760 ] ])
    end

    it "forbids agents and customers" do
      [ agent, customer ].each do |user|
        reset!
        sign_in_as(user)
        get "/api/v1/sla_policies"
        expect(response).to have_http_status(:forbidden)
      end
    end
  end

  describe "PATCH /sla_policies/:id" do
    let(:policy) { organization.sla_policies.find_by!(priority: "urgent") }

    it "lets an admin change the targets but not the priority" do
      sign_in_as(admin)

      patch "/api/v1/sla_policies/#{policy.id}", params: { first_response_minutes: 30, resolution_minutes: 120,
                                                            priority: "low" }, as: :json

      expect(response).to have_http_status(:ok)
      expect(json["sla_policy"]).to include("id" => policy.id, "priority" => "urgent",
                                            "first_response_minutes" => 30, "resolution_minutes" => 120)
    end

    it "forbids leads" do
      sign_in_as(lead)

      patch "/api/v1/sla_policies/#{policy.id}", params: { first_response_minutes: 30 }, as: :json

      expect(response).to have_http_status(:forbidden)
      expect(policy.reload.first_response_minutes).to eq(60)
    end

    it "rejects minutes that are not positive whole numbers" do
      sign_in_as(admin)

      [ 0, -5, 1.5, "soon", nil ].each do |minutes|
        patch "/api/v1/sla_policies/#{policy.id}", params: { first_response_minutes: minutes }, as: :json
        expect(response).to have_http_status(:unprocessable_content), minutes.inspect
      end
      expect(policy.reload.first_response_minutes).to eq(60)
    end

    it "returns 404 for another organization's policy" do
      other = create(:organization).tap(&:install_defaults!)
      sign_in_as(admin)

      patch "/api/v1/sla_policies/#{other.sla_policies.first.id}", params: { first_response_minutes: 1 }, as: :json

      expect(response).to have_http_status(:not_found)
    end
  end
end
