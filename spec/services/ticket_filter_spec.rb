require "rails_helper"

RSpec.describe TicketFilter do
  let(:organization) { create(:organization) }
  let(:agent) { create(:user, :agent, organization: organization) }
  let(:scope) { organization.tickets }

  def filter(params = {}, as = agent)
    described_class.new(scope, ActionController::Parameters.new(params), user: as).call
  end

  def ticket(**attributes)
    create(:ticket, organization: organization, **attributes)
  end

  it "filters by status and priority lists" do
    open_urgent = ticket(status: "open", priority: "urgent")
    ticket(status: "open", priority: "low")
    pending_high = ticket(status: "pending", priority: "high")
    ticket(status: "solved", priority: "urgent")

    expect(filter(status: %w[open pending], priority: %w[urgent high])).to contain_exactly(open_urgent, pending_high)
    expect(filter(status: "open,pending", priority: "urgent,high")).to contain_exactly(open_urgent, pending_high)
  end

  it "filters by assignee id, me and none" do
    other = create(:user, :agent, organization: organization)
    mine = ticket(assignee: agent)
    theirs = ticket(assignee: other)
    unassigned = ticket

    expect(filter(assignee_id: "me")).to eq([ mine ])
    expect(filter(assignee_id: "none")).to eq([ unassigned ])
    expect(filter(assignee_id: other.id.to_s)).to eq([ theirs ])
  end

  it "filters by team, category, requester and tag" do
    team = create(:team, organization: organization)
    category = create(:category, organization: organization)
    tagged = ticket(team: team, category: category)
    tagged.tags << create(:tag, organization: organization, name: "vip")
    ticket

    expect(filter(team_id: team.id)).to eq([ tagged ])
    expect(filter(category_id: category.id)).to eq([ tagged ])
    expect(filter(requester_id: tagged.requester_id)).to eq([ tagged ])
    expect(filter(tag: "VIP")).to eq([ tagged ])
  end

  it "filters by SLA state" do
    breached = ticket(first_response_due_at: 1.minute.ago)
    due_soon = ticket(first_response_due_at: 30.minutes.from_now)
    fine = ticket(first_response_due_at: 3.hours.from_now)

    expect(filter(sla: "breached")).to eq([ breached ])
    expect(filter(sla: "due_soon")).to eq([ due_soon ])
    expect(filter(sla: "ok")).to eq([ fine ])
  end

  it "filters by creation date in the organization's time zone" do
    # 2026-12-22 05:30 UTC is still the 21st in Chicago.
    late_on_21st = ticket(created_at: Time.utc(2026, 12, 22, 5, 30))
    on_22nd = ticket(created_at: Time.utc(2026, 12, 22, 7, 0))

    expect(filter(created_from: "2026-12-22")).to eq([ on_22nd ])
    expect(filter(created_to: "2026-12-21")).to eq([ late_on_21st ])
  end

  it "searches without duplicating tickets with several matching messages" do
    match = ticket(subject: "Login")
    create_list(:ticket_message, 3, ticket: match, body: "printer printer")
    ticket(subject: "Other")

    result = filter(q: "printer")

    expect(result.to_a).to eq([ match ])
    expect(result.count(:all)).to eq(1)
    expect(filter(q: "printer", sort: "created_desc").to_a).to eq([ match ])
  end

  it "sorts" do
    low = ticket(priority: "low", first_response_due_at: 2.hours.from_now, created_at: 2.days.ago)
    urgent = ticket(priority: "urgent", first_response_due_at: 1.hour.from_now, created_at: 1.day.ago)
    none = ticket(priority: "high", created_at: 3.days.ago)
    low.touch

    expect(filter(sort: "priority_desc")).to eq([ urgent, none, low ])
    expect(filter(sort: "created_desc")).to eq([ urgent, low, none ])
    expect(filter(sort: "due_asc")).to eq([ urgent, low, none ])
    expect(filter.first).to eq(low)
  end

  it "ignores staff-only filters for customers" do
    customer = create(:user, organization: organization)
    own = ticket(requester: customer)
    own.tags << create(:tag, organization: organization, name: "angry")

    expect(filter({ tag: "nomatch", assignee_id: "none", sla: "breached" }, customer)).to eq(Ticket.all.to_a)
  end

  it "ignores malformed values instead of failing" do
    t = ticket

    expect(filter(status: [ "bogus" ], sort: "nope", sla: "weird", created_from: "not-a-date")).to eq([])
    expect(filter(sort: "nope", sla: "weird", created_from: "not-a-date")).to eq([ t ])
  end
end
