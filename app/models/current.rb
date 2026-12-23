# Per-request state, reset automatically between requests and jobs.
class Current < ActiveSupport::CurrentAttributes
  attribute :session, :user, :organization
  # Positive while automation rules are applying their actions.
  attribute :automation_depth
end
