require "rails_helper"

RSpec.describe NotifyJob, type: :job do
  let(:organization) { create(:organization) }
  let(:lead) { create(:user, :lead, organization: organization, name: "Lee Lead") }
  let(:dana) { create(:user, :agent, organization: organization, name: "Dana Kim", email: "dana@example.com") }
  let(:agent) { create(:user, :agent, organization: organization) }
  let(:customer) { create(:user, organization: organization, email: "casey@example.com") }
  let(:ticket) { create(:ticket, :open, organization: organization, requester: customer) }

  def as(actor, &block)
    perform_enqueued_jobs(only: NotifyJob) { block.call(TicketUpdater.new(ticket, actor: actor)) }
  end

  def mail_to(address)
    ActionMailer::Base.deliveries.select { |mail| mail.to.include?(address) }
  end

  before { ActionMailer::Base.deliveries.clear }

  it "notifies Dana once when assigned to her, and not the actor" do
    as(lead) { |updater| updater.call(assignee_id: dana.id) }

    expect(Notification.pluck(:user_id, :kind)).to eq([ [ dana.id, "assigned" ] ])
    expect(Notification.sole).to have_attributes(ticket: ticket, organization: organization, read_at: nil)
    expect(Notification.sole.data).to include("actor" => { "id" => lead.id, "name" => "Lee Lead" })
    expect(mail_to(dana.email).sole.subject).to eq("[##{ticket.number}] Assigned to you: #{ticket.subject}")
  end

  it "does not notify agents who assign themselves" do
    as(dana) { |updater| updater.call(assignee_id: dana.id) }

    expect(Notification.count).to eq(0)
    expect(ActionMailer::Base.deliveries).to be_empty
  end

  it "streams the notification to the recipient" do
    expect { as(lead) { |updater| updater.call(assignee_id: dana.id) } }
      .to have_broadcasted_to("user:#{dana.id}").with { |payload|
        expect(payload["type"]).to eq("notification.created")
        expect(payload["notification"]).to include("kind" => "assigned", "read_at" => nil)
        expect(payload["notification"]["ticket"]).to eq("number" => ticket.number, "subject" => ticket.subject)
      }
  end

  it "tells the assignee about a customer reply in-app, and emails the requester a staff reply" do
    ticket.update!(assignee: dana)

    as(customer) { |updater| updater.add_message(body: "Still broken") }
    expect(Notification.pluck(:user_id, :kind)).to eq([ [ dana.id, "replied" ] ])
    expect(Notification.sole.data["excerpt"]).to eq("Still broken")
    expect(ActionMailer::Base.deliveries).to be_empty

    as(dana) { |updater| updater.add_message(body: "Try restarting it") }
    email = mail_to(customer.email).sole
    expect(email.subject).to eq("Re: [##{ticket.number}] #{ticket.subject}")
    expect(email.html_part.decoded).to include("Try restarting it")
    expect(Notification.count).to eq(1)
  end

  it "never emails the requester about internal notes" do
    ticket.update!(assignee: dana)

    as(agent) { |updater| updater.add_message(body: "Looks like a driver bug", internal: true) }

    expect(ActionMailer::Base.deliveries).to be_empty
    expect(Notification.sole).to have_attributes(user: dana, kind: "replied")
    expect(Notification.sole.data["internal"]).to be(true)
  end

  it "notifies mentioned staff instead of a plain reply notification" do
    ticket.update!(assignee: dana)

    as(agent) { |updater| updater.add_message(body: "@dana and @lead please look", internal: true) }

    expect(Notification.pluck(:user_id, :kind)).to contain_exactly([ dana.id, "mentioned" ])
  end

  it "matches mentions without a demo sandbox's +sb<hex> suffix" do
    ticket.update!(assignee: agent)
    dana.update!(email: "dana.kim+sb0a1b2c@acmecloud.example")

    as(agent) { |updater| updater.add_message(body: "@dana.kim can you check?", internal: true) }

    expect(Notification.pluck(:user_id, :kind)).to contain_exactly([ dana.id, "mentioned" ])
  end

  it "keeps other plus-address tags in the handle" do
    ticket.update!(assignee: agent)
    dana.update!(email: "dana.kim+support@acmecloud.example")

    as(agent) { |updater| updater.add_message(body: "@dana.kim can you check?", internal: true) }
    expect(Notification.where(kind: "mentioned")).to be_empty

    as(agent) { |updater| updater.add_message(body: "@dana.kim+support can you check?", internal: true) }
    expect(Notification.where(kind: "mentioned").pluck(:user_id)).to eq([ dana.id ])
  end

  it "emails the requester when the ticket is solved" do
    as(dana) { |updater| updater.call(status: "solved") }

    expect(mail_to(customer.email).map(&:subject)).to eq([ "[##{ticket.number}] Solved: #{ticket.subject}" ])
  end

  it "tells the team about a new unassigned ticket" do
    team = create(:team, organization: organization)
    [ dana, agent ].each { |member| team.team_memberships.create!(user: member) }

    perform_enqueued_jobs(only: NotifyJob) do
      TicketUpdater.create(organization, { subject: "VPN down", description: "Details", requester: customer, team_id: team.id }, actor: agent)
    end

    expect(Notification.pluck(:user_id, :kind)).to eq([ [ dana.id, "new_ticket" ] ])
    expect(mail_to(dana.email).sole.subject).to match(/\A\[#\d+\] New ticket: VPN down\z/)
  end

  it "notifies the assignee and the organization's leads and admins of an SLA breach" do
    admin = create(:user, :admin, organization: organization)
    lead
    create(:user, :lead, organization: organization, active: false)
    create(:user, :lead) # another organization
    ticket.update!(assignee: dana, first_response_due_at: 5.minutes.ago)

    perform_enqueued_jobs(only: NotifyJob) { SlaBreachJob.perform_now }

    expect(Notification.pluck(:user_id, :kind))
      .to contain_exactly([ dana.id, "sla_breached" ], [ lead.id, "sla_breached" ], [ admin.id, "sla_breached" ])
    expect(Notification.first.data).to include("sla" => "first_response")
  end

  it "queues notifications from the sla.breached announcement and never raises from it" do
    event = ticket.events.create!(action: "sla_breached", data: { kind: "resolution" })

    expect {
      ActiveSupport::Notifications.instrument("sla.breached", ticket: ticket, kind: "resolution", event: event)
    }.to have_enqueued_job(NotifyJob).with(ticket.id, [ event.id ])
    expect { ActiveSupport::Notifications.instrument("sla.breached", ticket: nil, kind: "resolution") }
      .not_to raise_error
  end

  it "sends no email for template organizations" do
    organization.update!(template: true)
    ticket.update!(assignee: dana)

    as(dana) { |updater| updater.add_message(body: "Fixed", status: "solved") }

    expect(ActionMailer::Base.deliveries).to be_empty
  end

  context "with production delivery" do
    around do |example|
      previous = ActionMailer::Base.delivery_method
      ActionMailer::Base.delivery_method = :outbox
      example.run
    ensure
      ActionMailer::Base.delivery_method = previous
    end

    it "captures a public reply to the requester as an OutboundEmail" do
      as(dana) { |updater| updater.add_message(body: "Try restarting it") }

      email = OutboundEmail.sole
      expect(email).to have_attributes(organization: organization, to: customer.email,
                                       subject: "Re: [##{ticket.number}] #{ticket.subject}",
                                       mailer_action: "ticket_mailer#replied")
      expect(email.html_body).to include("Try restarting it")
      expect(email.text_body).to include("Try restarting it")
      expect(ActionMailer::Base.deliveries).to be_empty
    end
  end
end
