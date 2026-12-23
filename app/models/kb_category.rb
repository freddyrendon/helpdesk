class KbCategory < ApplicationRecord
  include TenantScoped
  include Sluggable

  has_many :articles, class_name: "KbArticle", dependent: :nullify

  scope :ordered, -> { order(:position, :id) }

  normalizes :name, with: ->(name) { name.squish }

  validates :name, presence: true, length: { maximum: 100 }
  validates :description, length: { maximum: 500 }
  validates :icon, length: { maximum: 50 }
  validates :position, numericality: { only_integer: true, in: 0..10_000 }

  private
    def slug_source = :name
end
