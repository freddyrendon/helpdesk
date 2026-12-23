# Business-minute targets for one ticket priority. Minutes count only within the
# organization's business hours (see SlaCalculator).
class SlaPolicy < ApplicationRecord
  include TenantScoped

  DEFAULTS = {
    "urgent" => { first_response_minutes: 60, resolution_minutes: 240 },
    "high" => { first_response_minutes: 240, resolution_minutes: 1440 },
    "normal" => { first_response_minutes: 480, resolution_minutes: 2880 },
    "low" => { first_response_minutes: 1440, resolution_minutes: 5760 }
  }.freeze

  has_many :tickets, dependent: :nullify

  enum :priority, Ticket::PRIORITIES.index_by(&:itself), validate: true, prefix: true

  validates :priority, uniqueness: { scope: :organization_id }
  validates :first_response_minutes, :resolution_minutes,
            numericality: { only_integer: true, greater_than: 0, less_than: 1_000_000 }

  # Most urgent first.
  scope :by_priority, -> { in_order_of(:priority, Ticket::PRIORITIES.reverse) }
end
