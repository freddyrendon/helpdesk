require "rails_helper"

RSpec.describe SandboxPurgeJob do
  include DemoTemplateHelpers

  def sandbox(last_active_at)
    SandboxCloner.call(template: template).tap { |organization| organization.update_column(:last_active_at, last_active_at) }
  end

  def message_ids(organization) = TicketMessage.where(ticket_id: organization.tickets.select(:id)).select(:id)

  it "purges sandboxes idle for 24 hours and keeps fresh ones and the template" do
    stale = sandbox(25.hours.ago)
    fresh = sandbox(23.hours.ago)
    real = create(:organization, last_active_at: 3.days.ago)

    described_class.perform_now

    expect(Organization.exists?(stale.id)).to be(false)
    expect(Organization.where(id: [ fresh.id, real.id, template.id ]).count).to eq(3)
    expect(fresh.tickets.count).to eq(template.tickets.count)
  end

  it "leaves no row of the purged sandbox behind" do
    stale = sandbox(2.days.ago)
    user_ids = stale.users.ids
    ticket_ids = stale.tickets.ids
    message_ids = message_ids(stale).ids
    article_ids = stale.kb_articles.ids
    stale.users.first.sessions.create!

    described_class.perform_now

    expect(User.where(id: user_ids)).to be_empty
    expect(Session.where(user_id: user_ids)).to be_empty
    expect(Ticket.where(id: ticket_ids)).to be_empty
    expect(TicketMessage.where(id: message_ids)).to be_empty
    expect(TicketEvent.where(ticket_id: ticket_ids)).to be_empty
    expect(Tagging.where(ticket_id: ticket_ids)).to be_empty
    expect(TeamMembership.where(user_id: user_ids)).to be_empty
    expect(Notification.where(user_id: user_ids)).to be_empty
    expect(ArticleVote.where(kb_article_id: article_ids)).to be_empty
    expect(ActiveStorage::Attachment.where(record_type: "TicketMessage", record_id: message_ids)).to be_empty
  end

  it "keeps the template's blobs and purges blobs only the sandbox used" do
    stale = sandbox(2.days.ago)
    template_blob_ids = ActiveStorage::Attachment.where(record_type: "TicketMessage",
                                                        record_id: message_ids(template)).pluck(:blob_id)
    message = TicketMessage.find_by!(id: message_ids(stale).first.id)
    own = ActiveStorage::Blob.create_and_upload!(io: StringIO.new("log"), filename: "own.log", content_type: "text/plain")
    ActiveStorage::Attachment.create!(name: "attachments", record: message, blob: own)

    expect { described_class.perform_now }.to have_enqueued_job(ActiveStorage::PurgeJob).with(own).exactly(:once)

    expect(ActiveStorage::Blob.where(id: template_blob_ids).count).to eq(template_blob_ids.uniq.size)
  end

  it "closes the purged users' cable connections" do
    stale = sandbox(2.days.ago)
    dana = stale.users.find_by!(demo_persona: "agent")
    dana.sessions.create!

    expect { described_class.perform_now }.to have_broadcasted_to("action_cable/#{dana.to_gid_param}")
  end

  it "closes sockets only once the sandbox's sessions are gone" do
    stale = sandbox(2.days.ago)
    stale.users.find_by!(demo_persona: "agent").sessions.create!
    sessions_left = nil
    allow_any_instance_of(User).to receive(:disconnect_cable) { sessions_left = Session.count }

    described_class.perform_now

    expect(sessions_left).to eq(0)
  end

  it "keeps a sandbox that was used again before its lock was taken" do
    stale = sandbox(2.days.ago)
    allow(described_class).to receive(:idle?).and_return(false)

    described_class.perform_now

    expect(Organization.exists?(stale.id)).to be(true)
  end

  describe ".make_room" do
    it "is true under the cap" do
      sandbox(1.minute.ago)

      expect(described_class.make_room(max: 2)).to be(true)
    end

    it "purges the longest-idle sandbox at the cap" do
      older = sandbox(2.hours.ago)
      newer = sandbox(1.hour.ago)

      expect(described_class.make_room(max: 2)).to be(true)
      expect(Organization.exists?(older.id)).to be(false)
      expect(Organization.exists?(newer.id)).to be(true)
    end

    it "is false when every sandbox is in use" do
      busy = [ sandbox(1.minute.ago), sandbox(10.minutes.ago) ]

      expect(described_class.make_room(max: 2)).to be(false)
      expect(Organization.where(id: busy.map(&:id)).count).to eq(2)
    end
  end

  it "purges the rest even when disconnecting fails" do
    stale = sandbox(2.days.ago)
    stale.users.first.sessions.create!
    allow(ActionCable.server).to receive(:remote_connections).and_raise(RuntimeError, "cable down")

    described_class.perform_now

    expect(Organization.exists?(stale.id)).to be(false)
  end

  it "runs every hour" do
    recurring = YAML.load_file(Rails.root.join("config/recurring.yml"), aliases: true)

    expect(recurring.dig("production", "sandbox_purge")).to include("class" => "SandboxPurgeJob", "schedule" => "every hour")
  end
end
