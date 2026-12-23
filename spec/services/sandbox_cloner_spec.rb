require "rails_helper"

RSpec.describe SandboxCloner do
  include DemoTemplateHelpers

  subject(:sandbox) { described_class.call(template: template) }

  def ticket_ids(organization) = organization.tickets.select(:id)
  def messages(organization) = TicketMessage.where(ticket_id: ticket_ids(organization))
  def events(organization) = TicketEvent.where(ticket_id: ticket_ids(organization))
  def attachments(organization)
    ActiveStorage::Attachment.where(record_type: "TicketMessage", record_id: messages(organization).select(:id))
  end

  it "creates a fresh, active sandbox organization" do
    freeze_time

    expect(sandbox).to have_attributes(name: "Acme Cloud", sandbox: true, template: false,
                                       last_active_at: Time.current, time_zone: template.time_zone)
    expect(sandbox.slug).to match(/\Aacme-\h{6}\z/)
    expect(sandbox.ticket_sequence).to eq(template.ticket_sequence)
  end

  it "copies every org-scoped table with the same counts" do
    sandbox

    %i[users teams categories tags sla_policies tickets saved_views canned_responses automation_rules
       notifications kb_categories kb_articles].each do |association|
      expect(sandbox.public_send(association).count).to eq(template.public_send(association).count), association.to_s
    end
    expect(messages(sandbox).count).to eq(messages(template).count)
    expect(events(sandbox).count).to eq(events(template).count)
    expect(Tagging.where(ticket_id: ticket_ids(sandbox)).count).to eq(Tagging.where(ticket_id: ticket_ids(template)).count)
    expect(TeamMembership.where(team: sandbox.teams).count).to eq(TeamMembership.where(team: template.teams).count)
    expect(attachments(sandbox).count).to eq(attachments(template).count)
  end

  it "references no template row" do
    user_ids = sandbox.users.ids
    ticket_ids = sandbox.tickets.ids

    tickets = sandbox.tickets
    expect(tickets.pluck(:requester_id) - user_ids).to be_empty
    expect(tickets.where.not(assignee_id: nil).pluck(:assignee_id) - user_ids).to be_empty
    expect(tickets.where.not(team_id: nil).pluck(:team_id) - sandbox.teams.ids).to be_empty
    expect(tickets.where.not(category_id: nil).pluck(:category_id) - sandbox.categories.ids).to be_empty
    expect(tickets.where.not(sla_policy_id: nil).pluck(:sla_policy_id) - sandbox.sla_policies.ids).to be_empty
    expect(messages(sandbox).pluck(:author_id) - user_ids).to be_empty
    expect(events(sandbox).where.not(actor_id: nil).pluck(:actor_id) - user_ids).to be_empty
    expect(Tagging.where(ticket_id: ticket_ids).pluck(:tag_id) - sandbox.tags.ids).to be_empty
    expect(TeamMembership.where(team: sandbox.teams).pluck(:user_id) - user_ids).to be_empty
    expect(sandbox.saved_views.where.not(user_id: nil).pluck(:user_id) - user_ids).to be_empty
    expect(sandbox.canned_responses.where.not(user_id: nil).pluck(:user_id) - user_ids).to be_empty
    expect(sandbox.notifications.pluck(:user_id) - user_ids).to be_empty
    expect(sandbox.notifications.pluck(:ticket_id) - ticket_ids).to be_empty
    expect(sandbox.kb_articles.pluck(:kb_category_id).compact - sandbox.kb_categories.ids).to be_empty
    expect(sandbox.kb_articles.pluck(:author_id).compact - user_ids).to be_empty
  end

  it "remaps ids stored inside JSON" do
    template_rule_values = template.automation_rules.flat_map { |rule| rule.actions + rule.conditions }
    expect(template_rule_values.map { |item| item["type"] || item["field"] }).to include("set_team", "category_id")

    sandbox.automation_rules.each { |rule| expect(rule).to be_valid, rule.errors.full_messages.to_sentence }
    sandbox.saved_views.each do |view|
      %w[assignee_id team_id category_id requester_id].each do |key|
        next unless (value = view.filters[key]) && value.to_s.match?(/\A\d+\z/)

        expect(sandbox.public_send({ "assignee_id" => :users, "requester_id" => :users, "team_id" => :teams,
                                     "category_id" => :categories }[key]).ids).to include(value.to_i)
      end
    end
    remapped = sandbox.saved_views.flat_map { |view| view.filters.values_at("assignee_id", "team_id", "category_id") }
    expect(remapped.grep(/\A\d+\z/)).not_to be_empty

    { "assigned" => sandbox.users.ids, "team_changed" => sandbox.teams.ids,
      "category_changed" => sandbox.categories.ids }.each do |action, ids|
      values = events(sandbox).where(action: action).flat_map { |event| event.data.values_at("from", "to") }.compact
      expect(values).not_to be_empty, action
      expect(values - ids).to be_empty, action
    end
    message_ids = events(sandbox).where(action: %w[commented noted]).map { |event| event.data["message_id"] }
    expect(message_ids - messages(sandbox).ids).to be_empty
    rule_ids = events(sandbox).where(action: "automation_applied").map { |event| event.data["rule_id"] }
    expect(rule_ids - sandbox.automation_rules.ids).to be_empty
    actor_ids = sandbox.notifications.filter_map { |notification| notification.data.dig("actor", "id") }
    expect(actor_ids).not_to be_empty
    expect(actor_ids - sandbox.users.ids).to be_empty
  end

  it "keeps the same names, numbers and statuses" do
    signature = ->(organization) { organization.tickets.order(:number).pluck(:number, :subject, :status, :csat_score) }

    expect(signature.call(sandbox)).to eq(signature.call(template))
  end

  it "shifts every time so the newest ticket was created five minutes ago" do
    freeze_time
    offset = (5.minutes.ago - template.tickets.maximum(:created_at))

    expect(sandbox.tickets.maximum(:created_at)).to be_within(10.minutes).of(Time.current)
    expect(sandbox.tickets.maximum(:created_at)).to be_within(1.second).of(5.minutes.ago)

    shifted = ->(scope, column) { scope.order(:number).pluck(column) }
    %i[created_at updated_at first_responded_at solved_at last_activity_at].each do |column|
      expected = shifted.call(template.tickets, column).map { |time| time && time + offset }
      expect(shifted.call(sandbox.tickets, column).zip(expected)).to all(satisfy { |a, b| a.nil? ? b.nil? : (a - b).abs < 1 })
    end
    # Due dates of finished or breached targets move with everything else.
    settled = ->(organization) { organization.tickets.where.not(solved_at: nil) }
    %i[first_response_due_at resolution_due_at].each do |column|
      expected = shifted.call(settled.call(template), column).map { |time| time && time + offset }
      expect(shifted.call(settled.call(sandbox), column).zip(expected)).to all(satisfy { |a, b| a.nil? ? b.nil? : (a - b).abs < 1 })
    end
    expect(sandbox.notifications.maximum(:created_at)).to be_within(1.second).of(template.notifications.maximum(:created_at) + offset)
    expect(events(sandbox).maximum(:created_at)).to be_within(1.second).of(events(template).maximum(:created_at) + offset)
  end

  it "keeps the SLA picture: tickets breached in the template are breached in the sandbox" do
    breached = ->(organization) { organization.tickets.with_sla_state("breached").order(:number).pluck(:number) }

    expect(breached.call(sandbox)).to include(*breached.call(template))
  end

  it "counts running SLA targets again from the shifted creation time, so they fall in business hours" do
    running = sandbox.tickets.where(solved_at: nil)
                     .where.not(id: TicketEvent.where(action: "sla_breached").select(:ticket_id)).to_a
    expect(running).not_to be_empty

    zone = ActiveSupport::TimeZone[sandbox.time_zone]
    running.each do |ticket|
      policy = ticket.sla_policy
      expect(ticket.resolution_due_at)
        .to eq(SlaCalculator.add_business_minutes(sandbox, ticket.created_at, policy.resolution_minutes).floor(6))
      unless ticket.first_responded_at
        expect(ticket.first_response_due_at)
          .to eq(SlaCalculator.add_business_minutes(sandbox, ticket.created_at, policy.first_response_minutes).floor(6))
      end
      local = ticket.resolution_due_at.in_time_zone(zone)
      expect(local.on_weekday? && local.strftime("%H:%M").between?("09:00", "17:00")).to be(true), ticket.number.to_s
    end
  end

  it "rewrites emails with the sandbox's suffix, and keeps personas" do
    suffix = sandbox.slug.delete_prefix("acme-")
    alex = sandbox.users.find_by!(demo_persona: "admin")

    expect(alex.name).to eq("Alex Morgan")
    expect(alex.email).to eq(template.users.find_by!(demo_persona: "admin").email.sub("@", "+sb#{suffix}@"))
    expect(sandbox.users.pluck(:email)).to all(include("+sb#{suffix}@"))
  end

  it "links attachments to the template's blobs" do
    sandbox

    expect(attachments(sandbox).pluck(:blob_id)).to match_array(attachments(template).pluck(:blob_id))
    expect(attachments(sandbox).pluck(:record_id) - messages(sandbox).ids).to be_empty
  end

  it "keeps search vectors" do
    expect(sandbox.tickets.search("invoice").count).to eq(template.tickets.search("invoice").count)
  end

  it "makes independent sandboxes" do
    other = described_class.call(template: template)

    expect(other.id).not_to eq(sandbox.id)
    expect(other.tickets.ids & sandbox.tickets.ids).to be_empty
  end

  it "knows every organization table" do
    connection = ActiveRecord::Base.connection
    scoped = connection.tables.select { |table| connection.column_exists?(table, :organization_id) }

    expect(scoped - described_class::TABLES.keys - described_class::SKIPPED).to be_empty
  end

  it "drops ids that have no copy instead of keeping template ids" do
    rule = template.automation_rules.find_by!(name: "Route billing questions to the Billing team")
    view = template.saved_views.find_by!(name: "Billing queue")
    gone = Team.maximum(:id) + 1000
    rule.update_columns(actions: [ { "type" => "set_team", "value" => gone } ])
    view.update_columns(filters: view.filters.merge("team_id" => gone.to_s, "category_id" => [ gone.to_s ]))

    copy = sandbox
    expect(copy.automation_rules.find_by!(name: rule.name).actions).to eq([ { "type" => "set_team", "value" => nil } ])
    filters = copy.saved_views.find_by!(name: view.name).filters
    expect(filters).not_to have_key("team_id")
    expect(filters["category_id"]).to eq([])
  end

  it "retries with new digits when the slug or an email is taken" do
    taken = described_class.call(template: template).slug.delete_prefix("acme-")
    allow(SecureRandom).to receive(:hex).with(3).and_return(taken, "abc123")

    expect(described_class.call(template: template).slug).to eq("acme-abc123")
  end

  it "refuses an organization that is not a template" do
    expect { described_class.call(template: create(:organization)) }.to raise_error(ArgumentError)
  end

  it "clones the full template in under 3 seconds", :slow do
    expect { described_class.call(template: template) }.to perform_under(3).sec.warmup(0).times.sample(1).times
  end
end
