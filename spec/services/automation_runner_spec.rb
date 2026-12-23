require "rails_helper"

RSpec.describe AutomationRunner do
  let(:organization) { create(:organization, time_zone: "America/Chicago").tap(&:install_defaults!) }
  let(:customer) { create(:user, organization: organization, email: "pat@acme.com") }
  let(:agent) { create(:user, :agent, organization: organization) }
  let(:billing) { organization.categories.find_by!(name: "Billing") }
  let(:finance) { create(:team, organization: organization, name: "Finance") }

  def add_rule(conditions: [], actions: [ { type: "add_tag", value: "auto" } ], **attributes)
    create(:automation_rule, organization: organization, conditions: conditions, actions: actions, **attributes)
  end

  def open_ticket(**attributes)
    TicketUpdater.create(organization, { subject: "Help", description: "Details", requester: customer, **attributes }, actor: customer)
  end

  def applied(ticket)
    ticket.events.where(action: "automation_applied").order(:id).map { |event| event.data["rule_name"] }
  end

  def tags(ticket)
    ticket.tags.reload.pluck(:name)
  end

  it "applies a matching rule when a ticket is created" do
    rule = add_rule(name: "Billing to Finance",
                    conditions: [ { field: "category_id", operator: "eq", value: billing.id.to_s } ],
                    actions: [ { type: "set_team", value: finance.id }, { type: "add_tag", value: "billing" } ])

    ticket = open_ticket(category_id: billing.id)

    expect(ticket.reload.team).to eq(finance)
    expect(tags(ticket)).to eq([ "billing" ])
    event = ticket.events.find_by!(action: "automation_applied")
    expect(event).to have_attributes(actor: nil, data: { "rule_id" => rule.id, "rule_name" => "Billing to Finance" })
    expect(ticket.events.find_by!(action: "team_changed").actor).to be_nil
  end

  it "needs every condition to hold" do
    add_rule(conditions: [ { field: "category_id", operator: "eq", value: billing.id },
                           { field: "subject", operator: "contains", value: "refund" } ])

    expect(tags(open_ticket(category_id: billing.id))).to be_empty
    expect(tags(open_ticket(category_id: billing.id, subject: "Refund please"))).to eq([ "auto" ])
  end

  it "compares text ignoring case" do
    add_rule(conditions: [ { field: "subject", operator: "contains", value: "REFUND" },
                           { field: "description", operator: "eq", value: "charged twice" },
                           { field: "requester_email", operator: "in", value: [ "Pat@Acme.com" ] } ])

    expect(tags(open_ticket(subject: "My refund", description: "Charged Twice"))).to eq([ "auto" ])
  end

  it "supports neq and in on ids, priority and channel" do
    add_rule(conditions: [ { field: "category_id", operator: "neq", value: billing.id },
                           { field: "priority", operator: "in", value: %w[high urgent] },
                           { field: "channel", operator: "eq", value: "email" } ])

    expect(tags(open_ticket(priority: "high", channel: "email"))).to eq([ "auto" ])
    expect(tags(open_ticket(priority: "high", channel: "email", category_id: billing.id))).to be_empty
    expect(tags(open_ticket(priority: "low", channel: "email"))).to be_empty
  end

  it "ignores inactive rules, other organizations' rules and the other trigger" do
    add_rule(active: false)
    add_rule(trigger: "ticket_updated")
    create(:automation_rule)

    ticket = open_ticket

    expect(tags(ticket)).to be_empty
    expect(applied(ticket)).to be_empty
  end

  it "runs rules by position, each seeing the changes before it" do
    add_rule(name: "Second", position: 2, conditions: [ { field: "priority", operator: "eq", value: "high" } ],
             actions: [ { type: "set_priority", value: "urgent" } ])
    add_rule(name: "First", position: 1, actions: [ { type: "set_priority", value: "high" } ])

    ticket = open_ticket

    expect(ticket.reload.priority).to eq("urgent")
    expect(applied(ticket)).to eq([ "First", "Second" ])
  end

  it "gives a ticket raised to urgent on create the urgent due dates" do
    add_rule(actions: [ { type: "set_priority", value: "urgent" } ])

    travel_to(Time.utc(2026, 12, 21, 16, 0)) do
      ticket = open_ticket.reload
      policy = organization.sla_policies.find_by!(priority: "urgent")

      expect(ticket.sla_policy).to eq(policy)
      expect(ticket.first_response_due_at).to eq(
        SlaCalculator.add_business_minutes(organization, ticket.created_at, policy.first_response_minutes)
      )
      expect(ticket.resolution_due_at).to eq(
        SlaCalculator.add_business_minutes(organization, ticket.created_at, policy.resolution_minutes)
      )
    end
  end

  it "runs ticket_updated rules on field changes, without its own changes triggering rules again" do
    add_rule(name: "Raise", trigger: "ticket_updated", actions: [ { type: "set_priority", value: "urgent" } ])
    add_rule(name: "On create", actions: [ { type: "add_tag", value: "created" } ])
    ticket = open_ticket

    TicketUpdater.new(ticket, actor: agent).call(status: "open")

    expect(ticket.reload.priority).to eq("urgent")
    expect(applied(ticket)).to eq([ "On create", "Raise" ])
    expect(Current.automation_depth.to_i).to eq(0)
  end

  it "runs ticket_updated rules when a customer reply reopens a ticket, but not for a message alone" do
    add_rule(trigger: "ticket_updated")
    ticket = open_ticket

    TicketUpdater.new(ticket, actor: agent).add_message(body: "Note", internal: true)
    TicketUpdater.new(ticket, actor: agent).call(subject: ticket.subject)
    expect(applied(ticket)).to be_empty

    ticket.update!(status: "pending")
    TicketUpdater.new(ticket, actor: customer).add_message(body: "Still broken")
    expect(applied(ticket).size).to eq(1)
  end

  it "skips actions whose records are gone or no longer staff, and still records the rule" do
    leaver = create(:user, :agent, organization: organization)
    add_rule(name: "Route", actions: [ { type: "set_team", value: finance.id },
                                       { type: "set_assignee", value: leaver.id },
                                       { type: "add_tag", value: "routed" } ])
    finance.destroy!
    leaver.update!(active: false)

    ticket = open_ticket

    expect(ticket.reload).to have_attributes(team_id: nil, assignee_id: nil)
    expect(tags(ticket)).to eq([ "routed" ])
    expect(applied(ticket)).to eq([ "Route" ])
  end

  it "assigns and sets the status" do
    add_rule(actions: [ { type: "set_assignee", value: agent.id.to_s }, { type: "set_status", value: "solved" } ])

    ticket = open_ticket.reload

    expect(ticket).to have_attributes(assignee: agent, status: "solved", solved_at: be_present)
  end
end
