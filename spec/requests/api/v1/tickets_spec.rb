require "rails_helper"

RSpec.describe "Tickets", type: :request do
  let(:organization) { create(:organization) }
  let!(:agent) { create(:user, :agent, organization: organization, name: "Dana Kim") }
  let!(:customer) { create(:user, organization: organization) }
  let(:other_customer) { create(:user, organization: organization) }

  def create_ticket(**attributes)
    create(:ticket, organization: organization, requester: customer, **attributes)
  end

  describe "GET /tickets" do
    it "shows a customer only their own tickets, without team, tags or SLA" do
      own = create_ticket(team: create(:team, organization: organization), assignee: agent)
      own.tags << create(:tag, organization: organization)
      create(:ticket, organization: organization, requester: other_customer)
      sign_in_as(customer)

      get "/api/v1/tickets"

      expect(response).to have_http_status(:ok)
      expect(json["tickets"].pluck("number")).to eq([ own.number ])
      expect(json["tickets"].first.keys).not_to include("team", "tags", "sla")
      expect(json["tickets"].first["assignee"]).to include("name" => "Dana Kim")
    end

    it "shows staff every ticket in the organization in the documented shape" do
      ticket = create_ticket(assignee: agent, category: create(:category, organization: organization),
                             first_response_due_at: 2.hours.from_now)
      ticket.tags << create(:tag, organization: organization, name: "vip")
      create(:ticket)
      sign_in_as(agent)

      get "/api/v1/tickets"

      expect(json["meta"]).to eq("page" => 1, "pages" => 1, "count" => 1)
      expect(json["tickets"].sole.keys).to match_array(
        %w[number subject status priority channel category requester assignee team tags sla
           created_at updated_at last_activity_at first_responded_at csat_score message_count]
      )
      expect(json["tickets"].sole).to include(
        "first_responded_at" => nil,
        "tags" => [ "vip" ], "team" => nil,
        "requester" => include("id" => customer.id, "email" => customer.email, "avatar_color" => customer.avatar_color),
        "sla" => include("state" => "ok")
      )
    end

    it "lists first_responded_at as ISO8601 for staff, and not for customers" do
      create_ticket(first_responded_at: Time.utc(2026, 12, 1, 9, 30))
      sign_in_as(agent)

      get "/api/v1/tickets"
      expect(Time.iso8601(json["tickets"].sole["first_responded_at"])).to eq(Time.utc(2026, 12, 1, 9, 30))

      reset!
      sign_in_as(customer)

      get "/api/v1/tickets"
      expect(json["tickets"].sole.keys).not_to include("first_responded_at")
    end

    it "paginates with per_page capped at 100" do
      create_list(:ticket, 3, organization: organization, requester: customer)
      sign_in_as(agent)

      get "/api/v1/tickets", params: { per_page: 2, page: 2 }
      expect(json["tickets"].size).to eq(1)
      expect(json["meta"]).to eq("page" => 2, "pages" => 2, "count" => 3)

      get "/api/v1/tickets", params: { per_page: 1000 }
      expect(json["tickets"].size).to eq(3)
    end

    it "caps per_page at 100" do
      create_list(:ticket, 101, organization: organization, requester: customer)
      sign_in_as(agent)

      get "/api/v1/tickets", params: { per_page: 500 }

      expect(json["tickets"].size).to eq(100)
      expect(json["meta"]).to eq("page" => 1, "pages" => 2, "count" => 101)

      get "/api/v1/tickets", params: { page: 9 }
      expect(response).to have_http_status(:ok)
      expect(json["tickets"]).to eq([])
    end

    it "finds a ticket whose only match is in a message body, with correct counts" do
      match = create_ticket(subject: "Cannot log in")
      create_list(:ticket_message, 3, ticket: match, body: "my printer caught fire")
      create_ticket(subject: "Other thing")
      sign_in_as(agent)

      get "/api/v1/tickets", params: { q: "printer" }

      expect(json["tickets"].pluck("number")).to eq([ match.number ])
      expect(json["meta"]["count"]).to eq(1)
    end

    it "filters by sla=breached" do
      breached = create_ticket(first_response_due_at: 5.minutes.ago)
      create_ticket(first_response_due_at: 5.hours.from_now)
      sign_in_as(agent)

      get "/api/v1/tickets", params: { sla: "breached" }

      expect(json["tickets"].pluck("number")).to eq([ breached.number ])
      expect(json["tickets"].sole.dig("sla", "state")).to eq("breached")
    end
  end

  describe "GET /tickets/:number" do
    it "returns 404 for a ticket number that exists only in another organization" do
      foreign = create(:ticket)
      sign_in_as(agent)

      get "/api/v1/tickets/#{foreign.number}"

      expect(response).to have_http_status(:not_found)
      expect(json).to eq("error" => "not_found")
    end

    it "returns 404 to a customer for another customer's ticket" do
      theirs = create(:ticket, organization: organization, requester: other_customer)
      sign_in_as(customer)

      get "/api/v1/tickets/#{theirs.number}"

      expect(response).to have_http_status(:not_found)
    end

    it "omits staff-only timestamps and SLA from a customer's view" do
      ticket = create_ticket(first_responded_at: 1.hour.ago, first_response_due_at: 2.hours.ago)
      sign_in_as(customer)

      get "/api/v1/tickets/#{ticket.number}"

      expect(json["ticket"].keys).not_to include("first_responded_at", "solved_at", "closed_at", "sla", "team", "tags")
    end

    it "includes the description" do
      ticket = create_ticket(description: "Details here")
      sign_in_as(customer)

      get "/api/v1/tickets/#{ticket.number}"

      expect(json["ticket"]).to include("number" => ticket.number, "description" => "Details here")
      expect(json["ticket"]).not_to have_key("team")
    end
  end

  describe "POST /tickets" do
    it "lets a customer open a ticket for themself only" do
      sign_in_as(customer)

      post "/api/v1/tickets", params: { subject: "Broken", description: "It broke", priority: "high",
                                        requester_id: other_customer.id, assignee_id: agent.id,
                                        status: "solved", tags: [ "x" ] }, as: :json

      expect(response).to have_http_status(:created)
      ticket = organization.tickets.find_by!(number: json.dig("ticket", "number"))
      expect(ticket).to have_attributes(requester: customer, assignee: nil, status: "new", priority: "high",
                                        number: 1001, channel: "web")
      expect(ticket.tags).to be_empty
    end

    it "does not let a customer open an urgent ticket" do
      sign_in_as(customer)

      post "/api/v1/tickets", params: { subject: "Broken", priority: "urgent" }, as: :json

      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to eq([ "Priority is not available" ])
    end

    it "lets staff open a ticket on behalf of a customer" do
      team = create(:team, organization: organization)
      sign_in_as(agent)

      post "/api/v1/tickets", params: { subject: "Phoned in", description: "Details", requester_id: customer.id, channel: "phone",
                                        priority: "urgent", assignee_id: agent.id, team_id: team.id,
                                        tags: %w[vip] }, as: :json

      expect(response).to have_http_status(:created)
      expect(json["ticket"]).to include("channel" => "phone", "priority" => "urgent", "tags" => [ "vip" ],
                                        "team" => { "id" => team.id, "name" => team.name })
    end

    it "requires staff to name a requester in their own organization" do
      sign_in_as(agent)

      post "/api/v1/tickets", params: { subject: "No requester", description: "Details" }, as: :json
      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to eq([ "Requester must exist" ])

      post "/api/v1/tickets", params: { subject: "Foreign", description: "Details", requester_id: create(:user).id }, as: :json
      expect(response).to have_http_status(:not_found)
    end
  end

  describe "POST /tickets assignment rules" do
    it "does not let an agent create a ticket assigned to a teammate" do
      teammate = create(:user, :agent, organization: organization)
      sign_in_as(agent)

      post "/api/v1/tickets", params: { subject: "Dump", description: "Details", requester_id: customer.id, assignee_id: teammate.id }, as: :json

      expect(response).to have_http_status(:forbidden)
      expect(organization.tickets.count).to eq(0)

      post "/api/v1/tickets", params: { subject: "Mine", description: "Details", requester_id: customer.id, assignee_id: agent.id }, as: :json
      expect(response).to have_http_status(:created)
    end

    it "lets a lead create a ticket assigned to anyone" do
      sign_in_as(create(:user, :lead, organization: organization))

      post "/api/v1/tickets", params: { subject: "Yours", description: "Details", requester_id: customer.id, assignee_id: agent.id }, as: :json

      expect(response).to have_http_status(:created)
    end

    it "returns 404 when the requester is a staff member of the organization" do
      sign_in_as(agent)

      post "/api/v1/tickets", params: { subject: "Self", description: "Details", requester_id: agent.id }, as: :json

      expect(response).to have_http_status(:not_found)
    end
  end

  describe "PATCH /tickets/:number" do
    it "records status open→solved and sets solved_at" do
      ticket = create_ticket(status: "open")
      sign_in_as(agent)

      patch "/api/v1/tickets/#{ticket.number}", params: { status: "solved" }, as: :json

      expect(response).to have_http_status(:ok)
      expect(json.dig("ticket", "status")).to eq("solved")
      expect(ticket.reload.solved_at).to be_present
      expect(ticket.events.sole).to have_attributes(action: "status_changed", data: { "from" => "open", "to" => "solved" })
    end

    it "forbids customers" do
      ticket = create_ticket
      sign_in_as(customer)

      patch "/api/v1/tickets/#{ticket.number}", params: { status: "closed" }, as: :json

      expect(response).to have_http_status(:forbidden)
      expect(ticket.reload.status).to eq("new")
    end

    it "lets an agent change their own or unassigned tickets, and only assign to themself" do
      teammate = create(:user, :agent, organization: organization)
      unassigned = create_ticket
      theirs = create_ticket(assignee: teammate)
      sign_in_as(agent)

      patch "/api/v1/tickets/#{unassigned.number}", params: { assignee_id: teammate.id }, as: :json
      expect(response).to have_http_status(:forbidden)

      patch "/api/v1/tickets/#{unassigned.number}", params: { assignee_id: agent.id }, as: :json
      expect(response).to have_http_status(:ok)

      patch "/api/v1/tickets/#{theirs.number}", params: { priority: "high" }, as: :json
      expect(response).to have_http_status(:forbidden)
    end

    it "lets a lead reassign anything" do
      teammate = create(:user, :agent, organization: organization)
      ticket = create_ticket(assignee: agent)
      sign_in_as(create(:user, :lead, organization: organization))

      patch "/api/v1/tickets/#{ticket.number}", params: { assignee_id: teammate.id, add_tags: [ "vip" ] }, as: :json

      expect(response).to have_http_status(:ok)
      expect(json.dig("ticket", "assignee", "id")).to eq(teammate.id)
      expect(json.dig("ticket", "tags")).to eq([ "vip" ])
    end

    it "returns 404 for an assignee, team or category from another organization" do
      ticket = create_ticket
      sign_in_as(create(:user, :admin, organization: organization))

      [ { assignee_id: create(:user, :agent).id }, { team_id: create(:team).id },
        { category_id: create(:category).id } ].each do |change|
        patch "/api/v1/tickets/#{ticket.number}", params: change, as: :json
        expect(response).to have_http_status(:not_found)
      end
    end

    it "returns 422 for an unknown status" do
      ticket = create_ticket
      sign_in_as(agent)

      patch "/api/v1/tickets/#{ticket.number}", params: { status: "deleted" }, as: :json

      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to eq([ "Status is not included in the list" ])
    end
  end

  describe "GET /tickets/:number/events" do
    it "forbids customers, even on their own ticket" do
      ticket = create_ticket
      sign_in_as(customer)

      get "/api/v1/tickets/#{ticket.number}/events"

      expect(response).to have_http_status(:forbidden)
    end

    it "lists events for staff, oldest first" do
      ticket = create_ticket(status: "open")
      TicketUpdater.new(ticket, actor: agent).call(status: "pending")
      TicketUpdater.new(ticket, actor: agent).call(priority: "high")
      sign_in_as(agent)

      get "/api/v1/tickets/#{ticket.number}/events"

      expect(json["events"].pluck("action")).to eq(%w[status_changed priority_changed])
      expect(json["events"].first).to include("data" => { "from" => "open", "to" => "pending" },
                                              "actor" => include("id" => agent.id, "name" => "Dana Kim"))
    end
  end
end
