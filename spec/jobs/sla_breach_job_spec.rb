require "rails_helper"

RSpec.describe SlaBreachJob do
  let(:organization) { create(:organization) }

  def ticket(**attributes)
    create(:ticket, organization: organization, **attributes)
  end

  it "writes one sla_breached event per ticket and kind, however often it runs" do
    late = ticket(first_response_due_at: 10.minutes.ago, resolution_due_at: 5.minutes.ago)
    responded_late = ticket(first_responded_at: 1.minute.ago, first_response_due_at: 1.hour.ago)
    fine = ticket(first_response_due_at: 1.hour.from_now)
    met = ticket(first_responded_at: 2.hours.ago, first_response_due_at: 1.hour.ago)

    2.times { described_class.perform_now }

    events = TicketEvent.where(action: "sla_breached")
    expect(events.map { |event| [ event.ticket_id, event.data, event.actor_id ] }).to contain_exactly(
      [ late.id, { "kind" => "first_response" }, nil ],
      [ late.id, { "kind" => "resolution" }, nil ],
      [ responded_late.id, { "kind" => "first_response" }, nil ]
    )
    expect(events.where(ticket: [ fine, met ])).to be_empty
  end

  it "announces each new breach once for notifications" do
    late = ticket(first_response_due_at: 10.minutes.ago)
    received = []
    callback = ->(event) { received << event.payload.values_at(:ticket, :kind) }

    ActiveSupport::Notifications.subscribed(callback, "sla.breached") do
      2.times { described_class.perform_now }
    end

    expect(received).to eq([ [ late, "first_response" ] ])
  end

  it "ignores tickets solved before their targets" do
    solved = ticket(status: "solved", resolution_due_at: 1.minute.ago, first_response_due_at: 1.minute.ago)
    solved.update_columns(solved_at: 1.hour.ago)

    described_class.perform_now

    expect(TicketEvent.where(action: "sla_breached")).to be_empty
  end

  it "skips the demo template, whose breaches are cloned as data, but checks sandboxes" do
    template = create(:organization, template: true)
    sandbox = create(:organization, sandbox: true)
    late = { first_response_due_at: 10.minutes.ago }
    create(:ticket, organization: template, **late)
    in_sandbox = create(:ticket, organization: sandbox, **late)

    described_class.perform_now

    expect(TicketEvent.where(action: "sla_breached").pluck(:ticket_id)).to eq([ in_sandbox.id ])
  end

  it "is scheduled every five minutes" do
    recurring = YAML.load_file(Rails.root.join("config/recurring.yml"), aliases: true)

    %w[development production].each do |env|
      expect(recurring.dig(env, "sla_breach")).to include("class" => "SlaBreachJob", "schedule" => "every 5 minutes")
    end
  end
end
