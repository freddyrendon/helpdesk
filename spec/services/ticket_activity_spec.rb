require "rails_helper"

RSpec.describe TicketActivity do
  include ActiveJob::TestHelper

  let(:organization) { create(:organization) }
  let(:agent) { create(:user, :agent, organization: organization) }
  let(:dana) { create(:user, :agent, organization: organization, name: "Dana Kim") }
  let(:customer) { create(:user, organization: organization) }
  let(:ticket) { create(:ticket, :open, organization: organization, requester: customer, assignee: agent) }
  let(:staff_stream) { "ticket:#{ticket.id}:staff" }
  let(:public_stream) { "ticket:#{ticket.id}:public" }
  let(:org_stream) { "org:#{organization.id}" }

  let(:customer_ticket_keys) do
    %w[number subject status priority channel category requester assignee created_at updated_at
       last_activity_at csat_score message_count description csat_comment]
  end

  def updater(actor = agent)
    TicketUpdater.new(ticket, actor: actor)
  end

  it "sends an internal note to the staff stream only" do
    ticket

    expect { updater.add_message(body: "Customer is on the legacy plan", internal: true) }
      .to have_broadcasted_to(staff_stream).exactly(:once).with { |payload|
        expect(payload["messages"].sole).to include("body" => "Customer is on the legacy plan", "internal" => true)
        expect(payload["events"].map { |event| event["action"] }).to eq([ "noted" ])
      }
      .and have_broadcasted_to(org_stream).exactly(:once)
    expect { updater.add_message(body: "Another note", internal: true) }.not_to have_broadcasted_to(public_stream)
  end

  it "sends a public reply to customers without staff-only fields" do
    ticket

    expect { updater.add_message(body: "We are on it") }
      .to have_broadcasted_to(public_stream).exactly(:once).with { |payload|
        expect(payload["type"]).to eq("ticket.updated")
        expect(payload["messages"].sole).to include("body" => "We are on it")
        expect(payload["messages"].sole).not_to have_key("ai_generated")
        expect(payload).not_to have_key("events")
        expect(payload["ticket"].keys).to match_array(customer_ticket_keys)
      }
      .and have_broadcasted_to(staff_stream).exactly(:once)
  end

  it "sends only the public message of a change mixing a reply and an internal note" do
    ticket

    expect {
      Ticket.transaction do
        updater.add_message(body: "Escalating to billing", internal: true)
        updater.add_message(body: "We have escalated this")
      end
    }.to have_broadcasted_to(public_stream).exactly(:once).with { |payload|
      expect(payload["messages"].pluck("body")).to eq([ "We have escalated this" ])
      expect(payload.to_json).not_to include("Escalating to billing")
    }.and have_broadcasted_to(staff_stream).exactly(:once).with { |payload|
      expect(payload["messages"].pluck("body")).to eq([ "Escalating to billing", "We have escalated this" ])
      expect(payload["events"].pluck("action")).to eq(%w[noted commented])
    }
  end

  it "keeps tag and team changes off the customer stream" do
    ticket

    expect { updater.call(add_tags: [ "vip" ]) }.not_to have_broadcasted_to(public_stream)
  end

  it "announces new tickets to the organization stream" do
    expect {
      TicketUpdater.create(organization, { subject: "Printer jam", description: "Details", requester: customer }, actor: customer)
    }.to have_broadcasted_to(org_stream).exactly(:once).with { |payload|
      expect(payload["type"]).to eq("ticket.created")
      expect(payload["ticket"]).to include("subject" => "Printer jam", "tags" => [])
    }
  end

  it "broadcasts and enqueues nothing when the change rolls back" do
    ticket

    expect {
      Ticket.transaction do
        updater.call(status: "pending")
        updater.add_message(body: "Never sent")
        raise ActiveRecord::Rollback
      end
    }.to not_have_broadcasted_to(staff_stream)
      .and not_have_broadcasted_to(public_stream)
      .and not_have_broadcasted_to(org_stream)
      .and not_have_enqueued_job(NotifyJob)
  end

  it "dispatches once per stream when automation changes the ticket inside the same action" do
    create(:automation_rule, organization: organization, trigger: "ticket_updated",
                             conditions: [ { "field" => "priority", "operator" => "eq", "value" => "urgent" } ],
                             actions: [ { "type" => "set_assignee", "value" => dana.id } ])
    ticket

    expect {
      perform_enqueued_jobs(only: NotifyJob) { updater.call(priority: "urgent") }
    }.to have_broadcasted_to(staff_stream).exactly(:once).with { |payload|
      expect(payload["events"].map { |event| event["action"] })
        .to contain_exactly("priority_changed", "automation_applied", "assigned")
    }.and have_broadcasted_to(public_stream).exactly(:once)
      .and have_broadcasted_to(org_stream).exactly(:once)
    expect(Notification.where(kind: "assigned").pluck(:user_id)).to eq([ dana.id ])
  end

  it "enqueues one NotifyJob per ticket and action" do
    ticket

    expect { updater.add_message(body: "Done!", status: "solved") }
      .to have_enqueued_job(NotifyJob).exactly(:once)
  end
end
