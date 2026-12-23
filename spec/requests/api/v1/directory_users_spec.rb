require "rails_helper"

RSpec.describe "Directory users", type: :request do
  let(:organization) { create(:organization) }
  let!(:admin) { create(:user, :admin, organization: organization, name: "Ada Admin", email: "ada@example.com") }
  let!(:lead) { create(:user, :lead, organization: organization, name: "Lee Lead", email: "lee@example.com") }
  let!(:agent) { create(:user, :agent, organization: organization, name: "Gil Agent", email: "gil@example.com") }
  let!(:customer) { create(:user, organization: organization, name: "Cam Customer", email: "cam@buyer.test") }
  let!(:inactive) { create(:user, :agent, :inactive, organization: organization, name: "Ina Gone") }
  let!(:outsider) { create(:user, :agent, name: "Ora Outsider", email: "ora@example.com") }

  def list(**params)
    get "/api/v1/directory/users", params: params
    expect(response).to have_http_status(:ok)
    json["users"].pluck("id")
  end

  describe "access" do
    it "requires a session" do
      get "/api/v1/directory/users"

      expect(response).to have_http_status(:unauthorized)
    end

    it "forbids customers" do
      sign_in_as(customer)

      get "/api/v1/directory/users"

      expect(response).to have_http_status(:forbidden)
      expect(json).to eq("error" => "forbidden")
    end

    it "gives agents limited fields only" do
      sign_in_as(agent)

      get "/api/v1/directory/users", params: { q: "cam" }

      expect(json["users"]).to eq([ {
        "id" => customer.id, "name" => "Cam Customer", "email" => "cam@buyer.test", "role" => "customer",
        "avatar_color" => customer.avatar_color, "active" => true, "handle" => "cam"
      } ])
    end

    it "gives leads and admins the same fields as the admin users list, plus handle" do
      [ lead, admin ].each do |viewer|
        reset!
        sign_in_as(viewer)

        get "/api/v1/directory/users", params: { q: "cam" }

        expect(json["users"].sole.keys).to match_array(%w[id name email role active avatar_color title handle invitation_pending])
      end
    end

    it "adds handle to the admin users endpoints" do
      sign_in_as(admin)

      get "/api/v1/users/#{agent.id}"

      expect(json.dig("user", "handle")).to eq("gil")
    end
  end

  describe "listing" do
    before { sign_in_as(agent) }

    it "lists active users of the organization by name" do
      expect(list).to eq([ admin, customer, agent, lead ].map(&:id))
    end

    it "lists deactivated users only when asked" do
      expect(list(active: "false")).to eq([ inactive.id ])
      expect(list(active: "true")).not_to include(inactive.id)
    end

    it "filters by role, and by staff" do
      expect(list(role: "customer")).to eq([ customer.id ])
      expect(list(role: "lead")).to eq([ lead.id ])
      expect(list(role: "staff")).to eq([ admin, agent, lead ].map(&:id))
    end

    it "returns nobody for an unknown role" do
      expect(list(role: "owner")).to eq([])
    end

    it "matches q against name or email, ignoring case" do
      expect(list(q: "gIL aG")).to eq([ agent.id ])
      expect(list(q: "BUYER.test")).to eq([ customer.id ])
      expect(list(q: "a", role: "admin")).to eq([ admin.id ])
    end

    it "treats LIKE wildcards in q literally" do
      expect(list(q: "%")).to eq([])
      expect(list(q: "_")).to eq([])
    end

    it "uses only the first 200 characters of q" do
      long = create(:user, organization: organization, name: "z" * 200)

      expect(list(q: "#{'z' * 200}nomatch")).to eq([ long.id ])
    end

    it "never lists another organization's users, including the demo template's" do
      template = create(:organization, template: true)
      templated = create(:user, :agent, organization: template, name: "Tem Plate")

      expect(list(per_page: 100)).not_to include(outsider.id, templated.id)
      expect(list(q: "Ora")).to eq([])
      expect(list(q: "Tem Plate", role: "staff")).to eq([])
    end

    it "paginates with per_page capped at 100" do
      get "/api/v1/directory/users", params: { per_page: 3, page: 2 }
      expect(json["users"].pluck("id")).to eq([ lead.id ])
      expect(json["meta"]).to eq("page" => 2, "pages" => 2, "count" => 4)

      create_list(:user, 100, organization: organization)
      expect(list(per_page: 1000).size).to eq(100)
      expect(list.size).to eq(25)
    end
  end

  it "strips a demo sandbox's suffix from the handle, but not other plus tags" do
    sandbox = create(:organization, sandbox: true, slug: "acme-0a1b2c")
    viewer = create(:user, :agent, organization: sandbox, name: "Vi", email: "vi@example.com")
    create(:user, :agent, organization: sandbox, name: "Wu", email: "wu+vip@example.com")
    sign_in_as(viewer.reload)

    get "/api/v1/directory/users"

    expect(json["users"].pluck("email")).to eq(%w[vi+sb0a1b2c@example.com wu+vip+sb0a1b2c@example.com])
    expect(json["users"].pluck("handle")).to eq(%w[vi wu+vip])
  end
end

RSpec.describe "Directory invitation state", type: :request do
  let(:organization) { create(:organization) }

  before { create(:user, :agent, organization: organization, invited_at: Time.current) }

  it "tells leads and admins who is pending, not agents" do
    { lead: true, admin: true, agent: false }.each do |role, told|
      reset!
      sign_in_as(create(:user, role, organization: organization))

      get "/api/v1/directory/users"

      expect(json["users"].map { |user| user.key?("invitation_pending") }.uniq).to eq([ told ])
      expect(json["users"].pluck("invitation_pending")).to include(true) if told
    end
  end
end
