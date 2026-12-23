require "rails_helper"

RSpec.describe TicketUpdater do
  let(:organization) { create(:organization) }
  let(:agent) { create(:user, :agent, organization: organization, name: "Dana Kim") }
  let(:customer) { create(:user, organization: organization) }
  let(:ticket) { create(:ticket, :open, organization: organization, requester: customer) }

  def update(actor: agent, **attributes)
    described_class.new(ticket, actor: actor).call(attributes)
  end

  describe ".create" do
    it "numbers the ticket and records a created event" do
      created = described_class.create(organization, { subject: "Help", description: "Broken", requester: customer },
                                       actor: customer)

      expect(created).to be_persisted
      expect(created.number).to eq(1001)
      expect(created.events.pluck(:action, :actor_id)).to eq([ [ "created", customer.id ] ])
    end

    it "applies initial tags" do
      created = described_class.create(organization, { subject: "Help", description: "Details", requester: customer, tags: %w[VIP billing] },
                                       actor: agent)

      expect(created.tags.pluck(:name)).to contain_exactly("vip", "billing")
    end

    it "raises on invalid attributes and leaves nothing behind" do
      expect {
        described_class.create(organization, { subject: "", description: "Details", requester: customer }, actor: customer)
      }.to raise_error(ActiveRecord::RecordInvalid)
      expect([ Ticket.count, TicketEvent.count ]).to eq([ 0, 0 ])
    end
  end

  describe "#call" do
    it "records a status change with from/to and stamps solved_at" do
      update(status: "solved")

      event = ticket.events.sole
      expect(event).to have_attributes(action: "status_changed", actor: agent, data: { "from" => "open", "to" => "solved" })
      expect(ticket.reload.solved_at).to be_present
    end

    it "writes one event per changed field and none for unchanged ones" do
      team = create(:team, organization: organization, name: "Billing")

      update(status: "open", priority: "urgent", assignee_id: agent.id, team_id: team.id)

      expect(ticket.events.order(:id).pluck(:action, :data)).to eq([
        [ "priority_changed", { "from" => "normal", "to" => "urgent" } ],
        [ "assigned", { "from" => nil, "to" => agent.id, "from_name" => nil, "to_name" => "Dana Kim" } ],
        [ "team_changed", { "from" => nil, "to" => team.id, "from_name" => nil, "to_name" => "Billing" } ]
      ])
    end

    it "adds and removes tags with one event each way" do
      update(add_tags: %w[vip refund])
      update(add_tags: %w[vip], remove_tags: %w[refund])

      expect(ticket.tags.pluck(:name)).to eq([ "vip" ])
      expect(ticket.events.order(:id).pluck(:action, :data)).to eq([
        [ "tagged", { "tags" => %w[vip refund] } ],
        [ "untagged", { "tags" => %w[refund] } ]
      ])
    end

    it "bumps last_activity_at" do
      travel_to(1.hour.from_now) { update(priority: "high") }

      expect(ticket.reload.last_activity_at).to be > 30.minutes.from_now
    end

    it "runs every hook with the ticket, the new events and the actor" do
      calls = []
      described_class.hooks << ->(t, events, actor) { calls << [ t, events.map(&:action), actor ] }

      update(priority: "high")
      update(priority: "high")

      expect(calls).to eq([ [ ticket, [ "priority_changed" ], agent ], [ ticket, [], agent ] ])
    end

    it "rolls back the change when a hook fails" do
      described_class.hooks << ->(*) { raise "hook failed" }

      expect { update(status: "pending") }.to raise_error("hook failed")
      expect(ticket.reload.status).to eq("open")
      expect(ticket.events).to be_empty
    end
  end

  describe ".with_hooks" do
    it "swaps the hooks for a block and restores them afterwards" do
      before = described_class.hooks.dup
      added = ->(*) { }

      described_class.with_hooks([]) do
        expect(described_class.hooks).to eq([])
        described_class.hooks << added
      end

      expect(described_class.hooks).to eq(before)
    end
  end

  describe "#add_message" do
    def add(author, body: "Hi", internal: false)
      described_class.new(ticket, actor: author).add_message(body: body, internal: internal)
    end

    it "sets first_responded_at on the first public staff reply, not on an internal note" do
      add(agent, internal: true)
      expect(ticket.reload.first_responded_at).to be_nil

      freeze_time do
        add(agent)
        expect(ticket.reload.first_responded_at).to eq(Time.current)
      end

      expect { add(agent) }.not_to(change { ticket.reload.first_responded_at })
    end

    it "does not count the requester's own message as a first response" do
      add(customer)

      expect(ticket.reload.first_responded_at).to be_nil
    end

    it "reopens a pending or solved ticket when the customer replies" do
      %w[pending solved].each do |status|
        ticket.update!(status: status)

        add(customer)

        expect(ticket.reload.status).to eq("open")
        expect(ticket.events.where(action: "status_changed").last.data).to eq("from" => status, "to" => "open")
      end
    end

    it "moves a new ticket to open on the first public staff reply" do
      ticket.update!(status: "new")

      add(agent)

      expect(ticket.reload.status).to eq("open")
    end

    it "records commented and noted events and fires hooks" do
      seen = []
      described_class.hooks << ->(_ticket, events, _actor) { seen.concat(events.map(&:action)) }

      note = add(agent, internal: true)
      add(agent)

      expect(note).to have_attributes(internal: true, author: agent)
      expect(ticket.events.order(:id).pluck(:action)).to eq(%w[noted commented])
      expect(ticket.events.first.data).to eq("message_id" => note.id)
      expect(seen).to eq(%w[noted commented])
    end

    it "keeps message counters" do
      add(agent, internal: true)
      add(customer)

      expect(ticket.reload).to have_attributes(messages_count: 2, public_messages_count: 1)
    end
  end
end
