class Category < ApplicationRecord
  include TenantScoped

  DEFAULTS = [
    { name: "General", color: "#64748b" },
    { name: "Billing", color: "#16a34a" },
    { name: "Technical", color: "#2563eb" }
  ].freeze

  has_many :tickets, dependent: :nullify

  normalizes :name, with: ->(name) { name.squish }

  validates :name, presence: true, uniqueness: { scope: :organization_id, case_sensitive: false }
  validates :color, format: { with: /\A#\h{6}\z/, message: "must be a hex color like #2563eb" }
end
