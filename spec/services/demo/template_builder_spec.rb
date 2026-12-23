require "rails_helper"

RSpec.describe Demo::TemplateBuilder do
  include DemoTemplateHelpers

  let(:tickets) { template.tickets }

  def share(scope, total = tickets.count)
    scope.count.fdiv(total)
  end

  it "builds the Acme Cloud template organization" do
    expect(template).to have_attributes(name: "Acme Cloud", slug: "acme-demo", template: true, sandbox: false)
    expect(template.teams.pluck(:name)).to contain_exactly("Support", "Billing", "Engineering Escalations")
  end

  it "is idempotent" do
    expect { expect(described_class.call).to eq(template) }.not_to change(Organization, :count)
  end

  it "has the four personas and about ten staff and fifty customers" do
    personas = template.users.where.not(demo_persona: nil).pluck(:demo_persona, :name, :role)
    expect(personas).to contain_exactly(
      [ "admin", "Alex Morgan", "admin" ], [ "lead", "Priya Shah", "lead" ],
      [ "agent", "Dana Kim", "agent" ], [ "customer", "Maria Lopez", "customer" ]
    )
    expect(template.users.where(role: "admin").count).to eq(1)
    expect(template.users.where(role: "lead").count).to eq(2)
    expect(template.users.where(role: "agent").count).to eq(7)
    expect(template.users.where(role: "customer").count).to be_within(5).of(50)
    expect(template.users.where(role: User::STAFF_ROLES).pluck(:title)).to all(be_present)
    expect(template.users.pluck(:avatar_color)).to all(be_present)
    expect(TeamMembership.where(team: template.teams).count).to be >= 10
  end

  it "gives template users passwords nobody knows" do
    alex = template.users.find_by!(demo_persona: "admin")

    expect(alex.authenticate("password123")).to be(false)
    expect(alex.authenticate("password")).to be(false)
  end

  it "spreads about 400 tickets over 90 days with a realistic status mix" do
    expect(tickets.count).to be_within(20).of(400)
    expect(tickets.minimum(:created_at)).to be_within(2.days).of(90.days.ago)
    expect(tickets.maximum(:created_at)).to be > 1.day.ago
    expect(tickets.where(description: "")).to be_empty

    expect(share(tickets.where(status: %w[solved closed]))).to be_within(0.06).of(0.60)
    expect(share(tickets.where(status: %w[open pending]))).to be_within(0.05).of(0.25)
    expect(share(tickets.where(status: "new"))).to be_within(0.04).of(0.10)
    expect(share(tickets.where(status: "on_hold"))).to be_within(0.03).of(0.05)
  end

  it "threads every ticket with 0 to 7 messages after its description, and keeps the counters right" do
    counts = TicketMessage.where(ticket: tickets).group(:ticket_id).count
    expect(counts.values.max).to be <= 7
    expect(tickets.where.not(status: "new").map { |ticket| counts[ticket.id].to_i }.min).to be >= 1
    expect(tickets.map { |ticket| [ ticket.messages_count, ticket.public_messages_count ] })
      .to eq(tickets.map { |ticket| [ ticket.messages.count, ticket.messages.visible_to_customers.count ] })
    expect(TicketMessage.where(ticket: tickets, internal: true)).to exist
  end

  it "covers the five kinds of conversation" do
    expect(template.categories.pluck(:name)).to include("Account & Login", "Billing", "API & Integrations",
                                                        "Feature Requests", "Outages & Incidents")
    expect(tickets.distinct.count(:category_id)).to be >= 5
  end

  it "breaches about 12% of tickets' SLAs, with an event for each breach" do
    breached = Ticket.with_sla_state("breached", Time.current).merge(tickets)
    expect(share(breached)).to be_within(0.05).of(0.12)

    recorded = TicketEvent.where(ticket: tickets, action: "sla_breached").distinct.pluck(:ticket_id)
    expect(recorded).to match_array(breached.ids)
  end

  it "has CSAT on about 40% of solved tickets, averaging about 4.3" do
    solved = tickets.where(status: %w[solved closed])

    expect(share(solved.where.not(csat_score: nil), solved.count)).to be_within(0.07).of(0.40)
    expect(solved.average(:csat_score).to_f).to be_within(0.25).of(4.3)
  end

  it "records events for the ticket history" do
    events = TicketEvent.where(ticket: tickets)
    expect(events.where(action: "created").count).to eq(tickets.count)
    expect(events.distinct.pluck(:action)).to include("assigned", "status_changed", "commented", "tagged")
  end

  it "has a knowledge base, canned responses, automations, saved views and notifications" do
    expect(template.kb_categories.count).to eq(4)
    expect(template.kb_categories.map { |category| category.articles.count }).to all(be_between(4, 6))
    expect(template.kb_articles.where(status: "published").count).to be >= 16
    expect(template.canned_responses.count).to eq(8)
    expect(template.automation_rules.count).to eq(3)
    expect(template.automation_rules).to all(be_valid)
    expect(template.saved_views.where(shared: true).count).to eq(5)
    expect(template.saved_views).to all(be_valid)
    dana = template.users.find_by!(demo_persona: "agent")
    expect(dana.notifications.count).to be >= 8
    expect(dana.notifications.unread).to exist
    expect(tickets.where(assignee: dana).where(status: %w[open pending new])).to exist
  end

  it "gives the customer persona tickets in several states, one solved and waiting for a rating" do
    maria = template.users.find_by!(demo_persona: "customer")
    mine = tickets.where(requester: maria)

    expect(mine.distinct.pluck(:status).size).to be >= 3
    expect(mine.where(status: "solved", csat_score: nil)).to exist
  end

  it "attaches a few files to messages" do
    attachments = ActiveStorage::Attachment.where(record_type: "TicketMessage",
                                                  record_id: TicketMessage.where(ticket: tickets).select(:id))
    expect(attachments.count).to be_between(3, 20)
  end

  # SandboxCloner lands the newest ticket 5 minutes ago and moves everything with
  # it, so nothing may be later than that ticket by more, or it lands in the future.
  it "keeps its whole history within what a sandbox shows as the past" do
    limit = tickets.maximum(:created_at) + SandboxCloner::NEWEST_TICKET_AGE
    latest = %i[updated_at last_activity_at first_responded_at solved_at closed_at].to_h do |column|
      [ column, tickets.maximum(column) ]
    end
    latest[:messages] = TicketMessage.where(ticket: tickets).maximum(:created_at)
    latest[:events] = TicketEvent.where(ticket: tickets).maximum(:created_at)
    latest[:notifications] = template.notifications.maximum(:created_at)

    expect(latest.select { |_name, time| time > limit }).to be_empty
  end

  it "opens the queue on a natural mix of recent work, at varied times" do
    newest = tickets.maximum(:created_at)
    first_screen = tickets.order(updated_at: :desc, id: :desc).limit(20).to_a

    expect(first_screen.count { |ticket| %w[new open pending].include?(ticket.status) }).to be >= 12
    expect(first_screen.count { |ticket| ticket.updated_at > newest - 10.minutes }).to be <= 4
    expect(first_screen.map { |ticket| ticket.updated_at.change(sec: 0) }.uniq.size).to be >= 15
  end

  it "closes only tickets solved days ago" do
    expect(tickets.where(status: "closed", solved_at: 3.days.ago..)).to be_empty
    expect(tickets.where(status: "closed", closed_at: nil)).to be_empty
  end

  it "keeps search working" do
    expect(tickets.search("invoice")).to exist
  end

  it "builds the same data every time", :slow do
    signature = -> { template.tickets.order(:number).pluck(:subject, :status, :priority) }
    before = signature.call

    rebuilt = described_class.call(rebuild: true)

    expect(rebuilt.tickets.order(:number).pluck(:subject, :status, :priority)).to eq(before)
  end
end
