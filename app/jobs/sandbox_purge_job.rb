# Runs every hour (config/recurring.yml). Purges demo sandboxes nobody has used
# for IDLE (see Organization#purge!). Each one is checked again under its row
# lock, so a visitor who came back meanwhile keeps theirs.
class SandboxPurgeJob < ApplicationJob
  queue_as :default

  IDLE = 24.hours
  # At the sandbox cap, a sandbox idle this long may be purged early for a new visitor.
  MAKE_ROOM_IDLE = 30.minutes

  class << self
    # True when there is room for one more sandbox under `max`, purging the
    # longest-idle sandbox (idle at least MAKE_ROOM_IDLE) if needed.
    def make_room(max:)
      return true if Organization.where(sandbox: true, template: false).count < max

      since = MAKE_ROOM_IDLE.ago
      idle(since).order(Arel.sql("COALESCE(organizations.last_active_at, organizations.created_at)")).limit(3)
                 .any? { |organization| organization.purge! { |locked| idle?(locked, since) } }
    end

    def idle(since)
      Organization.where(sandbox: true, template: false)
                  .where("COALESCE(organizations.last_active_at, organizations.created_at) < ?", since)
    end

    def idle?(organization, since)
      (organization.last_active_at || organization.created_at) < since
    end
  end

  def perform(now: Time.current)
    since = now - IDLE
    self.class.idle(since).find_each do |organization|
      organization.purge! { |locked| self.class.idle?(locked, since) }
    rescue StandardError => error
      # One failure must not keep the rest alive.
      Rails.error.report(error, context: { organization_id: organization.id })
    end
  end
end
