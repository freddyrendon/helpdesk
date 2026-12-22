require "rails_helper"

RSpec.describe Ticket do
  let(:organization) { create(:organization) }

  describe "numbering" do
    it "numbers tickets per organization from 1001" do
      other = create(:organization)

      first = create(:ticket, organization: organization)
      second = create(:ticket, organization: organization)
      elsewhere = create(:ticket, organization: other)

      expect([ first.number, second.number, elsewhere.number ]).to eq([ 1001, 1002, 1001 ])
      expect(organization.reload.ticket_sequence).to eq(1002)
    end

    it "keeps a number already given (cloned or imported tickets)" do
      expect(create(:ticket, organization: organization, number: 5000).number).to eq(5000)
    end
  end

  describe "validations" do
    it "uses the documented statuses, priorities and channels" do
      expect(Ticket::STATUSES).to eq(%w[new open pending on_hold solved closed])
      expect(Ticket::PRIORITIES).to eq(%w[low normal high urgent])
      expect(Ticket::CHANNELS).to eq(%w[web email phone chat])
    end

    it "requires the requester to be a customer and the assignee to be staff" do
      agent = create(:user, :agent, organization: organization)
      customer = create(:user, organization: organization)

      ticket = build(:ticket, organization: organization, requester: agent, assignee: customer)

      expect(ticket).not_to be_valid
      expect(ticket.errors.full_messages).to include("Requester must be a customer", "Assignee must be an active staff member")
    end

    it "rejects an assignee, team or category from another organization" do
      ticket = build(:ticket, organization: organization,
                              assignee: create(:user, :agent), team: create(:team), category: create(:category))

      expect(ticket).not_to be_valid
      expect(ticket.errors.full_messages).to include("Assignee must belong to the same organization",
                                                     "Team must belong to the same organization",
                                                     "Category must belong to the same organization")
    end

    it "limits CSAT to 1..5" do
      expect(build(:ticket, organization: organization, csat_score: 6)).not_to be_valid
    end
  end

  describe "status timestamps" do
    it "stamps solved_at and closed_at, and clears solved_at on reopen" do
      ticket = create(:ticket, :open, organization: organization)

      freeze_time do
        ticket.update!(status: "solved")
        expect(ticket.solved_at).to eq(Time.current)

        ticket.update!(status: "closed")
        expect(ticket.closed_at).to eq(Time.current)
      end

      ticket.update!(status: "open")
      expect(ticket).to have_attributes(solved_at: nil, closed_at: nil)
    end

    it "stamps both when closing an unsolved ticket" do
      ticket = create(:ticket, :open, organization: organization)

      ticket.update!(status: "closed")

      expect(ticket.solved_at).to be_present
      expect(ticket.closed_at).to be_present
    end
  end

  describe "#sla_state" do
    let(:now) { Time.zone.parse("2026-12-22 12:00") }

    def state(**attributes)
      build(:ticket, organization: organization, **attributes).sla_state(now)
    end

    it "is ok without due dates" do
      expect(state).to eq("ok")
      expect(state(first_responded_at: now - 1.hour)).to eq("ok")
    end

    it "is ok while every due time is more than an hour away" do
      expect(state(first_response_due_at: now + 2.hours, resolution_due_at: now + 1.day)).to eq("ok")
    end

    it "is due_soon when an unmet due time is within 60 minutes" do
      expect(state(first_response_due_at: now + 30.minutes, resolution_due_at: now + 1.day)).to eq("due_soon")
      expect(state(first_responded_at: now - 1.hour, first_response_due_at: now,
                   resolution_due_at: now + 60.minutes)).to eq("due_soon")
    end

    it "is breached when an unmet due time has passed" do
      expect(state(first_response_due_at: now - 1.minute)).to eq("breached")
      expect(state(first_responded_at: now - 2.hours, first_response_due_at: now - 1.hour,
                   resolution_due_at: now - 1.minute)).to eq("breached")
    end

    it "stays breached when a target was met late" do
      expect(state(first_responded_at: now - 1.hour, first_response_due_at: now - 2.hours)).to eq("breached")
    end

    it "is met once responded and, if resolution is due, solved in time" do
      expect(state(first_responded_at: now - 2.hours, first_response_due_at: now - 1.hour)).to eq("met")
      expect(state(status: "solved", first_responded_at: now - 3.hours, solved_at: now - 2.hours,
                   first_response_due_at: now - 1.hour, resolution_due_at: now - 1.hour)).to eq("met")
    end

    it "agrees with the SQL used by the sla filter" do
      cases = {
        "ok" => {},
        "due_soon" => { first_response_due_at: now + 30.minutes },
        "breached" => { first_response_due_at: now - 1.minute },
        "met" => { first_responded_at: now - 2.hours, first_response_due_at: now - 1.hour }
      }
      tickets = cases.transform_values { |attributes| create(:ticket, organization: organization, **attributes) }

      %w[breached due_soon].each do |key|
        expect(Ticket.with_sla_state(key, now).to_a).to eq([ tickets[key] ])
      end
      expect(Ticket.with_sla_state("ok", now)).to contain_exactly(tickets["ok"], tickets["met"])
      tickets.each { |key, ticket| expect(ticket.sla_state(now)).to eq(key) }
    end
  end

  describe ".search" do
    it "matches subject, description, message bodies and the requester, once per ticket" do
      requester = create(:user, organization: organization, name: "Wanda Printwell")
      by_message = create(:ticket, organization: organization, subject: "Cannot log in")
      create_list(:ticket_message, 2, ticket: by_message, body: "The printer is jammed")
      by_subject = create(:ticket, organization: organization, subject: "Printer offline")
      by_requester = create(:ticket, organization: organization, requester: requester, subject: "Hello")
      create(:ticket, organization: organization, subject: "Unrelated")

      expect(Ticket.search("printer").to_a).to contain_exactly(by_message, by_subject)
      expect(Ticket.search("printwell").to_a).to eq([ by_requester ])
    end

    it "reads only the stored vectors of the organization's tickets" do
      ticket = create(:ticket, organization: organization, subject: "Login")
      create(:ticket_message, ticket: ticket, body: "printer jam")
      foreign = create(:ticket, subject: "Other")
      create(:ticket_message, ticket: foreign, body: "printer jam")

      relation = organization.tickets.search("printer")

      expect(relation.to_a).to eq([ ticket ])
      expect(relation.to_sql).not_to include("ticket_messages")
      expect(relation.to_sql).to include("tickets\".\"organization_id\" = #{organization.id}")
    end

    it "matches word prefixes, needs every word, and ignores punctuation" do
      ticket = create(:ticket, organization: organization, subject: "Printer offline in Building 4")

      expect(Ticket.search("print build")).to eq([ ticket ])
      expect(Ticket.search("printer nowhere")).to be_empty
      expect(Ticket.search("printer's !!")).to eq([ ticket ])
      expect(Ticket.search("  ")).to be_empty
    end

    it "keeps the search document current when the subject, requester or messages change" do
      ticket = create(:ticket, organization: organization, subject: "Hello")
      message = create(:ticket_message, ticket: ticket, body: "toaster")

      ticket.update!(subject: "Keyboard")
      ticket.requester.update!(name: "Zelda Quill")
      expect(Ticket.search("keyboard")).to eq([ ticket ])
      expect(Ticket.search("hello")).to be_empty
      expect(Ticket.search("zelda")).to eq([ ticket ])

      message.destroy!
      expect(Ticket.search("toaster")).to be_empty
    end

    it "lets customers search only what they can see" do
      ticket = create(:ticket, organization: organization)
      create(:ticket_message, :internal, ticket: ticket, author: create(:user, :agent, organization: organization),
                                         body: "secret escalation")

      expect(Ticket.search("escalation")).to include(ticket)
      expect(Ticket.customer_search("escalation")).to be_empty
    end
  end
end
