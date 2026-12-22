class Organization < ApplicationRecord
  # The database cascades these too, so bulk deletes (sandbox purge) stay consistent.
  has_many :users, dependent: :delete_all

  before_validation :assign_slug, on: :create

  SLUG_ATTEMPTS = 3

  validates :name, presence: true
  # Uniqueness is left to the database index; see create_with_unique_slug!.
  validates :slug, presence: true
  validate :time_zone_must_exist

  # assign_slug picks a free slug, but a concurrent sign-up can take it before the
  # insert. Each retry picks again; the savepoint keeps an outer transaction usable.
  def self.create_with_unique_slug!(attributes)
    attempts = 0
    begin
      transaction(requires_new: true) { create!(attributes) }
    rescue ActiveRecord::RecordNotUnique
      retry if (attempts += 1) < SLUG_ATTEMPTS
      raise
    end
  end

  # Extension point, called once when an organization registers. Default ticket
  # categories and SLA policies are added here by the features that own them.
  def install_defaults!
  end

  private
    def assign_slug
      return if slug.present? || name.blank?

      base = name.parameterize.presence || "workspace"
      self.slug = base
      suffix = 1
      self.slug = "#{base}-#{suffix += 1}" while Organization.exists?(slug: slug)
    end

    def time_zone_must_exist
      errors.add(:time_zone, "is not a known time zone") unless ActiveSupport::TimeZone[time_zone.to_s]
    end
end
