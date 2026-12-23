require "rails_helper"

RSpec.describe "Analytics", type: :request do
  let(:organization) { create(:organization, time_zone: "America/Chicago") }
  let(:zone) { ActiveSupport::TimeZone["America/Chicago"] }
  let(:admin) { create(:user, :admin, organization: organization) }
  let(:agent) { create(:user, :agent, organization: organization, name: "Alex Agent") }
  let(:other_agent) { create(:user, :agent, organization: organization, name: "Blair Agent") }

  # Tuesday 2026-12-22, noon in Chicago.
  around { |example| travel_to(Time.utc(2026, 12, 22, 18, 0), &example) }

  def at(day, hour = 10, minute = 0)
    zone.parse("#{day} #{format('%02d:%02d', hour, minute)}")
  end

  # update_columns, so status callbacks do not restamp the times under test.
  def ticket(created:, **columns)
    create(:ticket, organization: organization).tap { |record| record.update_columns(created_at: created, **columns) }
  end

  def report(**params)
    get "/api/v1/analytics", params: params
    expect(response).to have_http_status(:ok)
    json
  end

  describe "as an admin" do
    before { sign_in_as(admin) }

    it "takes the median of first responses in wall-clock minutes" do
      [ 30, 60, 90 ].each do |minutes|
        created = at("2026-12-21")
        ticket(created: created, status: "open", first_responded_at: created + minutes.minutes)
      end

      expect(report["summary"]["median_first_response_minutes"]).to eq(60)
    end

    it "takes the median resolution over tickets solved in the range, however old" do
      [ 100, 300 ].each do |minutes|
        solved_at = at("2026-12-21")
        ticket(created: solved_at - minutes.minutes, status: "solved", solved_at: solved_at)
      end
      ticket(created: at("2026-10-01"), status: "solved", solved_at: at("2026-10-02"))

      expect(report["summary"]["median_resolution_minutes"]).to eq(200)
    end

    it "computes SLA attainment over decided tickets only, rounded to 1 decimal" do
      created = at("2026-12-21")
      due = { first_response_due_at: created + 1.hour, resolution_due_at: created + 8.hours }
      met = { status: "solved", first_responded_at: created + 30.minutes, solved_at: created + 2.hours }
      2.times { ticket(created: created, **due, **met) }
      ticket(created: created, **due, **met, first_responded_at: created + 90.minutes) # late: breached
      ticket(created: created, status: "open", first_response_due_at: 1.day.from_now) # undecided
      ticket(created: created, status: "open") # no targets

      expect(report["summary"]["sla_attainment_pct"]).to eq(66.7)
    end

    it "averages CSAT over tickets solved in the range, to 2 decimals" do
      [ 5, 4, 4 ].each do |score|
        ticket(created: at("2026-12-20"), status: "solved", solved_at: at("2026-12-21"), csat_score: score)
      end
      ticket(created: at("2026-10-01"), status: "solved", solved_at: at("2026-10-02"), csat_score: 1)

      expect(report["summary"]).to include("csat_avg" => 4.33, "csat_responses" => 3)
    end

    it "counts created and solved in range, and backlog regardless of range" do
      ticket(created: at("2026-10-01"), status: "on_hold")
      ticket(created: at("2026-12-21"), status: "new")
      ticket(created: at("2026-10-01"), status: "solved", solved_at: at("2026-12-21"))
      ticket(created: at("2026-10-01"), status: "closed", solved_at: at("2026-10-02"))

      body = report

      expect(body["summary"]).to include("created" => 1, "solved" => 1, "backlog" => 2)
      expect(body["backlog_by_status"]).to eq([
        { "status" => "new", "count" => 1 }, { "status" => "open", "count" => 0 },
        { "status" => "pending", "count" => 0 }, { "status" => "on_hold", "count" => 1 }
      ])
    end

    it "returns empty metrics as nil or zero" do
      expect(report["summary"]).to eq(
        "created" => 0, "solved" => 0, "backlog" => 0, "median_first_response_minutes" => nil,
        "median_resolution_minutes" => nil, "sla_attainment_pct" => nil, "csat_avg" => nil, "csat_responses" => 0
      )
    end

    it "defaults to the last 30 days with every day in the series" do
      daily = report["series"]["daily"]

      expect(daily.size).to eq(30)
      expect(daily.first).to eq("date" => "2026-11-23", "created" => 0, "solved" => 0)
      expect(daily.last["date"]).to eq("2026-12-22")
    end

    it "bounds days by the organization's time zone" do
      ticket(created: at("2026-12-09", 23, 59)) # before
      ticket(created: at("2026-12-10", 0, 0))
      # 2026-12-11 05:59 UTC: the 10th in Chicago.
      ticket(created: at("2026-12-10", 23, 59), status: "solved", solved_at: at("2026-12-10", 23, 59))
      ticket(created: at("2026-12-11", 0, 0)) # after

      body = report(from: "2026-12-10", to: "2026-12-10")

      expect(body["summary"]).to include("created" => 2, "solved" => 1)
      expect(body["series"]["daily"]).to eq([ { "date" => "2026-12-10", "created" => 2, "solved" => 1 } ])
    end

    it "maps created tickets by local weekday and hour" do
      2.times { ticket(created: at("2026-12-20", 23, 30)) } # Sunday, Monday in UTC
      ticket(created: at("2026-12-21", 9))

      expect(report["heatmap"]).to eq([
        { "dow" => 0, "hour" => 23, "count" => 2 }, { "dow" => 1, "hour" => 9, "count" => 1 }
      ])
    end

    it "breaks created tickets down by category" do
      billing = create(:category, organization: organization, name: "Billing")
      2.times { ticket(created: at("2026-12-21"), category_id: billing.id) }
      ticket(created: at("2026-12-21"))

      expect(report["by_category"]).to eq([
        { "category" => "Billing", "count" => 2 }, { "category" => "Uncategorized", "count" => 1 }
      ])
    end

    it "reports each agent with activity" do
      created = at("2026-12-21")
      ticket(created: created, status: "solved", assignee_id: agent.id, first_responded_at: created + 20.minutes,
             solved_at: created + 1.hour, csat_score: 5)
      ticket(created: created, status: "open", assignee_id: agent.id, first_responded_at: created + 40.minutes)
      ticket(created: at("2026-10-01"), status: "solved", assignee_id: other_agent.id, solved_at: created)
      ticket(created: created)

      expect(report["by_agent"]).to eq([
        { "agent" => { "id" => agent.id, "name" => "Alex Agent" }, "assigned" => 2, "solved" => 1,
          "median_first_response_minutes" => 30.0, "csat_avg" => 5.0 },
        { "agent" => { "id" => other_agent.id, "name" => "Blair Agent" }, "assigned" => 0, "solved" => 1,
          "median_first_response_minutes" => nil, "csat_avg" => nil }
      ])
    end

    it "filters by team and by agent" do
      team = create(:team, organization: organization)
      ticket(created: at("2026-12-21"), team_id: team.id)
      ticket(created: at("2026-12-21"), assignee_id: agent.id)
      ticket(created: at("2026-12-21"))

      expect(report(team_id: team.id)["summary"]).to include("created" => 1, "backlog" => 1)
      expect(report(agent_id: agent.id)["summary"]).to include("created" => 1, "backlog" => 1)
      expect(report(agent_id: "me")["summary"]).to include("created" => 0)
    end

    it "lists a requested agent even without activity" do
      expect(report(agent_id: other_agent.id)["by_agent"].pluck("assigned", "solved")).to eq([ [ 0, 0 ] ])
    end

    it "404s ids from another organization, and customers as agents" do
      elsewhere = create(:organization)
      [ { agent_id: create(:user, :agent, organization: elsewhere).id },
        { team_id: create(:team, organization: elsewhere).id },
        { agent_id: create(:user, organization: organization).id },
        { agent_id: "nope" },
        { agent_id: [ agent.id ] },
        { team_id: [ "1" ] } ].each do |params|
        get "/api/v1/analytics", params: params

        expect(response).to have_http_status(:not_found), params.inspect
      end
    end

    it "never counts another organization's tickets" do
      create(:ticket)

      expect(report["summary"]).to include("created" => 0, "backlog" => 0)
    end

    it "rejects bad dates and ranges over 366 days" do
      [ { from: "yesterday" }, { to: "2026-02-30" }, { from: "20261201" }, { from: [ "2026-12-01" ] },
        { from: "2026-12-02", to: "2026-12-01" }, { from: "2025-12-21", to: "2026-12-22" } ].each do |params|
        get "/api/v1/analytics", params: params

        expect(response).to have_http_status(:unprocessable_content), params.inspect
        expect(json["errors"]).to be_present
      end

      expect(report(from: "2025-12-22", to: "2026-12-22")["series"]["daily"].size).to eq(366)
    end

    it "runs the same number of queries however many agents and tickets there are" do
      count = lambda do
        queries = 0
        subscriber = ->(*, payload) { queries += 1 unless %w[SCHEMA TRANSACTION].include?(payload[:name]) }
        ActiveSupport::Notifications.subscribed(subscriber, "sql.active_record") { report }
        queries
      end
      ticket(created: at("2026-12-21"), assignee_id: agent.id)
      report
      before = count.call
      3.times { ticket(created: at("2026-12-21"), assignee_id: create(:user, :agent, organization: organization).id) }

      expect(count.call).to eq(before)
    end
  end

  it "lets leads see any agent" do
    ticket(created: at("2026-12-21"), assignee_id: agent.id)
    sign_in_as(create(:user, :lead, organization: organization))

    expect(report(agent_id: agent.id)["summary"]["created"]).to eq(1)
  end

  it "forces agents to their own data" do
    team = create(:team, organization: organization)
    ticket(created: at("2026-12-21"), assignee_id: agent.id)
    2.times { ticket(created: at("2026-12-21"), assignee_id: other_agent.id, team_id: team.id) }
    sign_in_as(agent)

    [ {}, { agent_id: other_agent.id }, { team_id: team.id }, { agent_id: "me" } ].each do |params|
      body = report(**params)

      expect(body["summary"]["created"]).to eq(1), params.inspect
      expect(body["by_agent"].map { |row| row["agent"]["id"] }).to eq([ agent.id ])
    end
  end

  it "is closed to customers" do
    sign_in_as(create(:user, organization: organization))

    get "/api/v1/analytics"

    expect(response).to have_http_status(:forbidden)
  end
end
