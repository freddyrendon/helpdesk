require "rails_helper"

RSpec.describe "Audit events", type: :request do
  let(:organization) { create(:organization) }
  let(:admin) { create(:user, :admin, organization: organization) }
  let(:ticket) { create(:ticket, organization: organization, subject: "Printer on fire") }

  def event(action, ticket: self.ticket, **attributes)
    create(:ticket_event, ticket: ticket, action: action, **attributes)
  end

  def actions
    json["events"].pluck("action")
  end

  it "shows leads and admins the organization's events, newest first" do
    event("created", created_at: 1.day.ago)
    assigned = event("assigned", actor: admin, data: { "to" => "Alex" })
    event("noted", ticket: create(:ticket))

    %i[lead admin].each do |role|
      reset!
      sign_in_as(create(:user, role, organization: organization))

      get "/api/v1/audit_events"

      expect(response).to have_http_status(:ok)
      expect(actions).to eq(%w[assigned created])
      expect(json["events"].first).to include(
        "id" => assigned.id, "data" => { "to" => "Alex" }, "actor" => { "id" => admin.id, "name" => admin.name },
        "ticket" => { "number" => ticket.number, "subject" => "Printer on fire" }
      )
      expect(json["events"].first["created_at"]).to be_present
      expect(json["events"].last["actor"]).to be_nil
      expect(json["meta"]).to eq("page" => 1, "pages" => 1, "count" => 2)
    end
  end

  it "paginates" do
    26.times { |n| event("commented", created_at: n.minutes.ago) }
    sign_in_as(admin)

    get "/api/v1/audit_events", params: { page: 2 }

    expect(json["events"].size).to eq(1)
    expect(json["meta"]).to eq("page" => 2, "pages" => 2, "count" => 26)
  end

  it "filters by actor, action and ticket number" do
    other = create(:ticket, organization: organization)
    event("assigned", actor: admin)
    event("noted")
    event("noted", ticket: other, actor: admin)
    sign_in_as(admin)

    get "/api/v1/audit_events?actor_id=#{admin.id}"
    expect(actions).to eq(%w[noted assigned])

    get "/api/v1/audit_events?action=noted"
    expect(actions).to eq(%w[noted noted])

    get "/api/v1/audit_events?action=noted&ticket_number=#{other.number}&actor_id=#{admin.id}"
    expect(json["events"].map { |row| row["ticket"]["number"] }).to eq([ other.number ])
  end

  it "rejects an unknown action" do
    sign_in_as(admin)

    get "/api/v1/audit_events?action=deleted"

    expect(response).to have_http_status(:unprocessable_content)
    expect(json["errors"]).to be_present
  end

  it "404s an actor from another organization" do
    sign_in_as(admin)

    get "/api/v1/audit_events?actor_id=#{create(:user, :agent).id}"

    expect(response).to have_http_status(:not_found)
  end

  it "tolerates malformed params" do
    sign_in_as(admin)

    get "/api/v1/audit_events?actor_id[]=#{admin.id}"
    expect(response).to have_http_status(:not_found)

    [ "page=-1", "page=abc", "ticket_number=abc", "ticket_number=99999999999999999999" ].each do |query|
      get "/api/v1/audit_events?#{query}"

      expect(response).to have_http_status(:ok), query
    end
  end

  it "is closed to agents and customers" do
    event("created")

    [ create(:user, :agent, organization: organization), create(:user, organization: organization) ].each do |user|
      reset!
      sign_in_as(user)

      get "/api/v1/audit_events"

      expect(response).to have_http_status(:forbidden)
    end
  end
end
