# An email the app "sent": production delivers mail here (OutboxDelivery)
# instead of to a provider, and leads and admins read it in the outbox.
class OutboundEmail < ApplicationRecord
  include TenantScoped

  validates :to, presence: true
end
