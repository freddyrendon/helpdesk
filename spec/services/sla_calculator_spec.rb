require "rails_helper"

RSpec.describe SlaCalculator do
  let(:organization) { create(:organization, time_zone: "America/Chicago") }
  let(:zone) { ActiveSupport::TimeZone["America/Chicago"] }
  let(:customer) { create(:user, organization: organization) }
  let(:agent) { create(:user, :agent, organization: organization) }

  def chicago(string) = zone.parse(string)

  describe ".add_business_minutes" do
    def add(from, minutes) = described_class.add_business_minutes(organization, chicago(from), minutes)

    # Review Focus #3. 30 minutes on Friday, the rest from Monday 09:00.
    it "carries a Friday afternoon target over the weekend in the organization's time zone" do
      expect(add("2026-12-18 16:30", 240)).to eq(chicago("2026-12-21 12:30"))
      expect(add("2026-12-18 16:30", 180)).to eq(chicago("2026-12-21 11:30"))
    end

    it "starts the clock at opening time when created before hours" do
      expect(add("2026-12-21 07:00", 60)).to eq(chicago("2026-12-21 10:00"))
    end

    it "starts the clock the next open day when created after hours" do
      expect(add("2026-12-21 18:00", 60)).to eq(chicago("2026-12-22 10:00"))
    end

    it "ends exactly at closing time when the minutes run out there" do
      expect(add("2026-12-21 16:00", 60)).to eq(chicago("2026-12-21 17:00"))
    end

    it "skips days whose hours are empty" do
      organization.update!(business_hours: organization.business_hours.merge("sat" => nil, "sun" => [ "10:00", "12:00" ]))

      expect(add("2026-12-18 16:30", 60)).to eq(chicago("2026-12-20 10:30"))
    end

    it "uses each organization's own time zone and returns UTC-comparable times" do
      organization.update!(time_zone: "Europe/Berlin")
      berlin = ActiveSupport::TimeZone["Europe/Berlin"]

      due = described_class.add_business_minutes(organization, berlin.parse("2026-12-21 08:00"), 30)

      expect(due).to eq(berlin.parse("2026-12-21 09:30"))
      expect(due.utc).to eq(Time.utc(2026, 12, 21, 8, 30))
    end

    it "raises Unreachable when the business hours cannot fit the target" do
      organization.update!(business_hours: { "mon" => [ "09:00", "09:01" ] })

      expect { add("2026-12-21 08:00", 5760) }.to raise_error(SlaCalculator::Unreachable)
    end

    it "spans several days for long targets" do
      expect(add("2026-12-21 09:00", 2880)).to eq(chicago("2026-12-28 17:00"))
    end
  end

  describe ".apply!" do
    before { organization.install_defaults! }

    it "sets due dates from created_at and the priority's policy" do
      ticket = travel_to(chicago("2026-12-18 16:30")) do
        create(:ticket, organization: organization, requester: customer, priority: "urgent")
      end

      described_class.apply!(ticket)

      expect(ticket.reload).to have_attributes(
        sla_policy: organization.sla_policies.find_by!(priority: "urgent"),
        first_response_due_at: chicago("2026-12-21 09:30"),
        resolution_due_at: chicago("2026-12-21 12:30")
      )
    end

    it "clears due dates when the priority has no policy" do
      organization.sla_policies.where(priority: "low").delete_all
      ticket = create(:ticket, organization: organization, requester: customer, priority: "low",
                               first_response_due_at: 1.hour.from_now)

      expect { described_class.apply!(ticket) }.not_to raise_error
      expect(ticket.reload).to have_attributes(sla_policy_id: nil, first_response_due_at: nil, resolution_due_at: nil)
      expect(described_class.state(ticket)).to eq("ok")
    end
  end

  describe "through TicketUpdater" do
    it "creates the ticket, leaving unreachable due dates nil, when business hours are too narrow" do
      organization.update!(business_hours: { "mon" => [ "09:00", "09:01" ] })
      organization.sla_policies.find_by!(priority: "urgent").update!(resolution_minutes: 5760)

      ticket = travel_to(chicago("2026-12-21 08:00")) do
        TicketUpdater.create(organization, { subject: "Down", description: "Details", requester: customer, priority: "urgent" },
                             actor: customer)
      end

      # One minute a week: 60 minutes fit in 60 Mondays; 5760 do not fit in MAX_DAYS.
      expect(ticket.reload).to have_attributes(sla_policy: organization.sla_policies.find_by!(priority: "urgent"),
                                               first_response_due_at: chicago("2026-12-21 09:01") + 59.weeks,
                                               resolution_due_at: nil)
      expect(described_class.state(ticket, now: chicago("2026-12-22 12:00"))).to eq("ok")
    end


    before { organization.install_defaults! }

    it "sets due dates on create and recomputes them from created_at when the priority changes" do
      ticket = travel_to(chicago("2026-12-21 10:00")) do
        TicketUpdater.create(organization, { subject: "Down", description: "Details", requester: customer }, actor: customer)
      end
      expect(ticket).to have_attributes(first_response_due_at: chicago("2026-12-22 10:00"),
                                        resolution_due_at: chicago("2026-12-29 10:00"))

      travel_to(chicago("2026-12-21 11:00")) do
        TicketUpdater.new(ticket, actor: agent).call(priority: "urgent")
      end

      expect(ticket.reload).to have_attributes(
        sla_policy: organization.sla_policies.find_by!(priority: "urgent"),
        first_response_due_at: chicago("2026-12-21 11:00"),
        resolution_due_at: chicago("2026-12-21 14:00")
      )
    end

    it "leaves due dates alone on other changes" do
      ticket = TicketUpdater.create(organization, { subject: "Down", description: "Details", requester: customer }, actor: customer)
      due = ticket.first_response_due_at

      travel 2.hours do
        TicketUpdater.new(ticket, actor: agent).call(status: "pending")
      end

      expect(ticket.reload.first_response_due_at).to eq(due)
    end

    it "does not raise for an organization without policies" do
      organization.sla_policies.delete_all

      ticket = TicketUpdater.create(organization, { subject: "Down", description: "Details", requester: customer, priority: "high" },
                                    actor: customer)

      expect(ticket).to have_attributes(sla_policy_id: nil, first_response_due_at: nil, resolution_due_at: nil)
      expect(described_class.state(ticket)).to eq("ok")
    end
  end

  describe ".state" do
    let(:now) { Time.zone.parse("2026-12-22 12:00") }

    def state(**attributes)
      described_class.state(build(:ticket, organization: organization, **attributes), now: now)
    end

    it "is ok without due dates" do
      expect(state).to eq("ok")
      expect(state(first_responded_at: now - 1.hour)).to eq("ok")
    end

    it "is ok while every unmet target has 60 minutes and a quarter of its window left" do
      expect(state(created_at: now - 1.hour, first_response_due_at: now + 2.hours,
                   resolution_due_at: now + 1.day)).to eq("ok")
    end

    it "is due_soon when an unmet target has less than 60 minutes left" do
      expect(state(created_at: now - 1.hour, first_response_due_at: now + 59.minutes)).to eq("due_soon")
      expect(state(created_at: now - 1.hour, first_response_due_at: now + 60.minutes)).to eq("ok")
      expect(state(first_responded_at: now - 1.hour, created_at: now - 3.hours, first_response_due_at: now,
                   resolution_due_at: now + 30.minutes)).to eq("due_soon")
    end

    it "is due_soon when an unmet target has less than a quarter of its window left" do
      # Window 40h, 9h left (22.5%).
      expect(state(created_at: now - 31.hours, resolution_due_at: now + 9.hours)).to eq("due_soon")
      # Window 40h, 11h left (27.5%).
      expect(state(created_at: now - 29.hours, resolution_due_at: now + 11.hours)).to eq("ok")
    end

    it "is breached when an unmet target has passed, and stays breached when met late" do
      expect(state(first_response_due_at: now - 1.minute)).to eq("breached")
      expect(state(first_responded_at: now - 1.hour, first_response_due_at: now - 2.hours)).to eq("breached")
      expect(state(first_responded_at: now - 2.hours, first_response_due_at: now - 1.hour,
                   resolution_due_at: now - 1.minute)).to eq("breached")
    end

    it "is met once responded and, if resolution is due, solved in time" do
      expect(state(first_responded_at: now - 2.hours, first_response_due_at: now - 1.hour)).to eq("met")
      expect(state(status: "solved", first_responded_at: now - 3.hours, solved_at: now - 2.hours,
                   first_response_due_at: now - 1.hour, resolution_due_at: now - 1.hour)).to eq("met")
    end

    it "is met for a responded ticket after it is solved within its targets" do
      organization.install_defaults!
      ticket = travel_to(now - 4.hours) do
        TicketUpdater.create(organization, { subject: "Down", description: "Details", requester: customer, priority: "urgent" },
                             actor: customer)
      end
      travel_to(now - 3.hours) { TicketUpdater.new(ticket, actor: agent).add_message(body: "On it", status: "solved") }

      expect(described_class.state(ticket.reload, now: now)).to eq("met")
    end

    it "keeps the resolution clock running for a responded, unsolved ticket" do
      expect(state(created_at: now - 1.hour, first_responded_at: now - 30.minutes,
                   first_response_due_at: now, resolution_due_at: now + 1.day)).to eq("ok")
    end
  end

  describe "SQL filter" do
    let(:now) { Time.zone.parse("2026-12-22 12:00") }

    it "classifies tickets exactly as .state does" do
      fixtures = {
        "no targets" => [ "ok", {} ],
        "far" => [ "ok", { created_at: now - 1.hour, first_response_due_at: now + 3.hours } ],
        "under an hour" => [ "due_soon", { created_at: now - 1.hour, first_response_due_at: now + 59.minutes } ],
        "exactly an hour" => [ "ok", { created_at: now - 1.hour, first_response_due_at: now + 60.minutes } ],
        "under a quarter" => [ "due_soon", { created_at: now - 31.hours, resolution_due_at: now + 9.hours } ],
        "over a quarter" => [ "ok", { created_at: now - 29.hours, resolution_due_at: now + 11.hours } ],
        "responded, resolution soon" => [ "due_soon", { created_at: now - 3.hours, first_responded_at: now - 2.hours,
                                                        first_response_due_at: now,
                                                        resolution_due_at: now + 10.minutes } ],
        "overdue" => [ "breached", { created_at: now - 2.hours, first_response_due_at: now - 1.minute } ],
        "met late" => [ "breached", { created_at: now - 3.hours, first_responded_at: now - 1.hour,
                                      first_response_due_at: now - 2.hours } ],
        "met" => [ "met", { created_at: now - 3.hours, first_responded_at: now - 2.hours,
                            first_response_due_at: now - 1.hour } ],
        "solved in time" => [ "met", { created_at: now - 4.hours, status: "solved", first_responded_at: now - 3.hours,
                                       first_response_due_at: now - 1.hour, resolution_due_at: now - 1.hour } ],
        "solved late" => [ "breached", { created_at: now - 4.hours, status: "solved", first_responded_at: now - 3.hours,
                                         first_response_due_at: now - 1.hour, resolution_due_at: now - 3.hours } ]
      }
      tickets = fixtures.transform_values { |(_state, attributes)| create(:ticket, organization: organization, **attributes) }
      # Saving stamps solved_at with the current time; pin it relative to `now`.
      tickets.values_at("solved in time", "solved late").each { |ticket| ticket.update_columns(solved_at: now - 2.hours) }
      expected = fixtures.transform_values(&:first)

      expect(tickets.transform_values { |ticket| described_class.state(ticket.reload, now: now) }).to eq(expected)
      { "ok" => %w[ok met], "due_soon" => %w[due_soon], "breached" => %w[breached] }.each do |filter, states|
        names = expected.select { |_name, state| states.include?(state) }.keys
        expect(organization.tickets.with_sla_state(filter, now)).to match_array(tickets.values_at(*names)), filter
      end
      expect(described_class.outcome_counts(organization.tickets, now))
        .to eq([ expected.values.count("met"), expected.values.count("breached") ])
    end
  end
end
