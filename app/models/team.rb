class Team < ApplicationRecord
  include TenantScoped

  has_many :team_memberships, dependent: :delete_all
  has_many :members, through: :team_memberships, source: :user
  has_many :tickets, dependent: :nullify

  normalizes :name, with: ->(name) { name.squish }

  validates :name, presence: true, uniqueness: { scope: :organization_id, case_sensitive: false }
end
