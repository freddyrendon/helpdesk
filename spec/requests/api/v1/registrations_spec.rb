require "rails_helper"

RSpec.describe "Registrations", type: :request do
  let(:params) do
    { organization_name: "Acme Corp", name: "Alex Morgan", email: "alex@acme.test", password: "password123" }
  end

  describe "POST /api/v1/registrations" do
    it "creates the organization with an admin, installs defaults and signs in" do
      installed = []
      allow_any_instance_of(Organization).to receive(:install_defaults!) { |org| installed << org.slug }

      post "/api/v1/registrations", params: params, as: :json

      expect(response).to have_http_status(:created)
      expect(installed).to eq([ "acme-corp" ])
      expect(json.dig("organization", "slug")).to eq("acme-corp")
      expect(json.dig("user", "role")).to eq("admin")
      expect(Organization.sole.last_active_at).to be_present

      get "/api/v1/me"
      expect(response).to have_http_status(:ok)
    end

    it "gives the new organization its default categories and SLA policies" do
      post "/api/v1/registrations", params: params, as: :json

      expect(response).to have_http_status(:created)
      organization = Organization.find_by!(slug: "acme-corp")
      expect(organization.sla_policies.pluck(:priority, :first_response_minutes, :resolution_minutes))
        .to contain_exactly([ "urgent", 60, 240 ], [ "high", 240, 1440 ], [ "normal", 480, 2880 ], [ "low", 1440, 5760 ])
      expect(organization.categories.pluck(:name)).to eq(%w[General Billing Technical])
    end

    it "suffixes a colliding slug" do
      create(:organization, name: "Acme Corp")

      post "/api/v1/registrations", params: params, as: :json

      expect(json.dig("organization", "slug")).to eq("acme-corp-2")
    end

    it "returns 422 and creates nothing when the user is invalid" do
      create(:user, email: "ALEX@acme.test")

      expect { post "/api/v1/registrations", params: params, as: :json }
        .not_to change { [ Organization.count, User.count ] }

      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to include("Email has already been taken")
    end

    it "returns 422 when the organization name is missing" do
      post "/api/v1/registrations", params: params.except(:organization_name), as: :json

      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to include("Organization name can't be blank")
    end

    # Simulates losing a race: the pre-insert checks see nothing, the unique index does.
    it "retries the slug when another registration takes it first" do
      create(:organization, name: "Acme Corp")
      lookups = 0
      allow(Organization).to receive(:exists?).and_wrap_original do |original, *args, **kwargs|
        (lookups += 1) == 1 ? false : original.call(*args, **kwargs)
      end

      post "/api/v1/registrations", params: params, as: :json

      expect(response).to have_http_status(:created)
      expect(json.dig("organization", "slug")).to eq("acme-corp-2")
    end

    it "gives up after three slug collisions with a 422" do
      create(:organization, name: "Acme Corp")
      lookups = 0
      allow(Organization).to receive(:exists?) { lookups += 1; false }

      post "/api/v1/registrations", params: params, as: :json

      expect(response).to have_http_status(:unprocessable_content)
      expect(json).to eq("errors" => [ "Slug has already been taken" ])
      expect(lookups).to eq(3)
    end

    it "returns 422 when the email is taken between validation and insert" do
      create(:user, email: "alex@acme.test")
      allow_any_instance_of(ActiveRecord::Validations::UniquenessValidator).to receive(:validate_each)

      expect { post "/api/v1/registrations", params: params, as: :json }
        .not_to change { [ Organization.count, User.count ] }

      expect(response).to have_http_status(:unprocessable_content)
      expect(json).to eq("errors" => [ "Email has already been taken" ])
    end

    it "requires the CSRF token" do
      with_forgery_protection { post "/api/v1/registrations", params: params, as: :json }

      expect(response).to have_http_status(:unprocessable_content)
      expect(Organization.count).to eq(0)
    end
  end

  describe "POST /api/v1/portal/:org_slug/registrations" do
    let!(:organization) { create(:organization, name: "Acme Corp") }
    let(:customer_params) { params.except(:organization_name) }

    it "creates a customer in that organization and signs in" do
      post "/api/v1/portal/acme-corp/registrations", params: customer_params.merge(role: "admin"), as: :json

      expect(response).to have_http_status(:created)
      expect(json.dig("user", "role")).to eq("customer")
      expect(organization.users.sole.email).to eq("alex@acme.test")

      get "/api/v1/me"
      expect(json.dig("organization", "slug")).to eq("acme-corp")
    end

    it "returns 404 for an unknown organization" do
      post "/api/v1/portal/nope/registrations", params: customer_params, as: :json

      expect(response).to have_http_status(:not_found)
      expect(json).to eq("error" => "not_found")
    end

    it "returns 404 for the demo template organization" do
      organization.update!(template: true)

      post "/api/v1/portal/acme-corp/registrations", params: customer_params, as: :json

      expect(response).to have_http_status(:not_found)
    end

    it "returns 422 for a short password" do
      post "/api/v1/portal/acme-corp/registrations", params: customer_params.merge(password: "short"), as: :json

      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to include("Password is too short (minimum is 8 characters)")
    end
  end
end
