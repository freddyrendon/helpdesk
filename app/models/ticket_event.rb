class TicketEvent < ApplicationRecord
  ACTIONS = %w[created status_changed priority_changed assigned team_changed tagged untagged category_changed
               commented noted sla_breached automation_applied csat_submitted].freeze

  belongs_to :ticket
  # Nil for system actors (automations, SLA checks).
  belongs_to :actor, class_name: "User", optional: true

  validates :action, inclusion: { in: ACTIONS }

  scope :chronological, -> { order(:created_at, :id) }
end
