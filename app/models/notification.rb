# An in-app notice for a staff member about a ticket. NotifyJob creates them;
# UserChannel streams them as they arrive.
class Notification < ApplicationRecord
  include TenantScoped

  KINDS = %w[assigned mentioned replied sla_breached new_ticket].freeze

  belongs_to :user
  belongs_to :ticket

  validates :kind, inclusion: { in: KINDS }

  scope :unread, -> { where(read_at: nil) }
  # Unread first, then newest.
  scope :inbox_order, -> { order(Arel.sql("notifications.read_at IS NOT NULL"), created_at: :desc, id: :desc) }
end
