require "rails_helper"

RSpec.describe "Automation rules", type: :request do
  let(:organization) { create(:organization) }
  let(:admin) { create(:user, :admin, organization: organization) }
  let(:lead) { create(:user, :lead, organization: organization) }
  let(:agent) { create(:user, :agent, organization: organization) }
  let(:customer) { create(:user, organization: organization) }
  let(:team) { create(:team, organization: organization) }
  let(:payload) do
    { name: "Refunds", trigger: "ticket_created",
      conditions: [ { field: "subject", operator: "contains", value: "refund" } ],
      actions: [ { type: "set_team", value: team.id }, { type: "add_tag", value: "billing" } ] }
  end
  let!(:second) { create(:automation_rule, organization: organization, name: "B", position: 2) }
  let!(:first) { create(:automation_rule, organization: organization, name: "A", position: 1) }
  let!(:foreign) { create(:automation_rule) }

  def names
    json["automation_rules"].pluck("name")
  end

  %i[agent lead admin].each do |role|
    it "lets an #{role} list and view the organization's rules in order" do
      sign_in_as(send(role))

      get "/api/v1/automation_rules"
      expect(response).to have_http_status(:ok)
      expect(names).to eq(%w[A B])

      get "/api/v1/automation_rules/#{first.id}"
      expect(json["automation_rule"]).to include(
        "id" => first.id, "name" => "A", "active" => true, "trigger" => "ticket_created", "position" => 1,
        "conditions" => [], "actions" => [ { "type" => "add_tag", "value" => "auto" } ]
      )
    end
  end

  it "forbids customers everything" do
    sign_in_as(customer)

    get "/api/v1/automation_rules"
    expect(response).to have_http_status(:forbidden)
    get "/api/v1/automation_rules/#{first.id}"
    expect(response).to have_http_status(:forbidden)
    post "/api/v1/automation_rules", params: payload, as: :json
    expect(response).to have_http_status(:forbidden)
  end

  %i[agent lead].each do |role|
    it "forbids an #{role} every write" do
      sign_in_as(send(role))

      post "/api/v1/automation_rules", params: payload, as: :json
      expect(response).to have_http_status(:forbidden)
      patch "/api/v1/automation_rules/#{first.id}", params: { name: "X" }, as: :json
      expect(response).to have_http_status(:forbidden)
      delete "/api/v1/automation_rules/#{first.id}"
      expect(response).to have_http_status(:forbidden)
      patch "/api/v1/automation_rules/reorder", params: { ids: [ second.id, first.id ] }, as: :json
      expect(response).to have_http_status(:forbidden)
      expect(organization.automation_rules.ordered.pluck(:name)).to eq(%w[A B])
    end
  end

  it "lets an admin create a rule at the end of the list, update and delete it" do
    sign_in_as(admin)

    post "/api/v1/automation_rules", params: payload, as: :json
    expect(response).to have_http_status(:created)
    expect(json["automation_rule"]).to include(
      "name" => "Refunds", "position" => 3, "conditions" => payload[:conditions].map(&:stringify_keys),
      "actions" => payload[:actions].map(&:stringify_keys)
    )
    id = json["automation_rule"]["id"]

    patch "/api/v1/automation_rules/#{id}", params: { active: false, conditions: [] }, as: :json
    expect(response).to have_http_status(:ok)
    expect(json["automation_rule"]).to include("active" => false, "conditions" => [], "name" => "Refunds")

    delete "/api/v1/automation_rules/#{id}"
    expect(response).to have_http_status(:no_content)
    expect(AutomationRule.exists?(id)).to be(false)
  end

  it "answers 422 for malformed shapes and another organization's ids" do
    sign_in_as(admin)
    other_team = create(:team)

    [ payload.merge(conditions: "subject"), payload.merge(trigger: "nope"),
      payload.merge(actions: [ { type: "set_team", value: other_team.id } ]) ].each do |params|
      post "/api/v1/automation_rules", params: params, as: :json
      expect(response).to have_http_status(:unprocessable_content), params.inspect
      expect(json["errors"]).to be_present
    end
  end

  it "answers 404 for another organization's rule" do
    sign_in_as(admin)

    get "/api/v1/automation_rules/#{foreign.id}"
    expect(response).to have_http_status(:not_found)
    patch "/api/v1/automation_rules/#{foreign.id}", params: { name: "X" }, as: :json
    expect(response).to have_http_status(:not_found)
    delete "/api/v1/automation_rules/#{foreign.id}"
    expect(response).to have_http_status(:not_found)
  end

  describe "PATCH /automation_rules/reorder" do
    before { sign_in_as(admin) }

    it "sets positions in the given order" do
      patch "/api/v1/automation_rules/reorder", params: { ids: [ second.id, first.id ] }, as: :json

      expect(response).to have_http_status(:ok)
      expect(names).to eq(%w[B A])
      expect([ second.reload.position, first.reload.position ]).to eq([ 1, 2 ])
    end

    it "answers 404 when an id is another organization's" do
      patch "/api/v1/automation_rules/reorder", params: { ids: [ second.id, first.id, foreign.id ] }, as: :json

      expect(response).to have_http_status(:not_found)
      expect(foreign.reload.position).to eq(0)
    end

    it "answers 422 unless every rule is listed exactly once" do
      [ [ second.id ], [ second.id, second.id, first.id ], [], "x" ].each do |ids|
        patch "/api/v1/automation_rules/reorder", params: { ids: ids }, as: :json
        expect(response).to have_http_status(:unprocessable_content), ids.inspect
      end
    end
  end
end
