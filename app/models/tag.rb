class Tag < ApplicationRecord
  include TenantScoped

  has_many :taggings, dependent: :delete_all
  has_many :tickets, through: :taggings

  # "Refund Request" and "refund-request" are the same tag.
  normalizes :name, with: ->(name) { name.to_s.strip.downcase.gsub(/\s+/, "-") }

  validates :name, presence: true, length: { maximum: 40 },
                   uniqueness: { scope: :organization_id }

  def self.normalize(names)
    Array(names).map { |name| normalize_value_for(:name, name) }.compact_blank.uniq
  end
end
