# Runs every hour (config/recurring.yml). Purges demo sandboxes nobody has used
# for IDLE (see Organization#purge!). Each one is locked and checked again
# first, so a visitor who came back meanwhile keeps theirs.
class SandboxPurgeJob < ApplicationJob
  queue_as :default

  IDLE = 24.hours

  def perform(now: Time.current)
    stale(now).ids.each do |id|
      Organization.transaction { stale(now).lock.find_by(id: id)&.purge! }
    rescue StandardError => error
      # One failure must not keep the rest alive.
      Rails.error.report(error, context: { organization_id: id })
    end
  end

  private
    def stale(now)
      Organization.where(sandbox: true, template: false)
                  .where("COALESCE(organizations.last_active_at, organizations.created_at) < ?", now - IDLE)
    end
end
