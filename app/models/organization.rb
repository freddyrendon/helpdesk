class Organization < ApplicationRecord
  # The database cascades these too, so bulk deletes (sandbox purge) stay consistent.
  has_many :users, dependent: :delete_all

  before_validation :assign_slug, on: :create

  validates :name, presence: true
  validates :slug, presence: true, uniqueness: true
  validate :time_zone_must_exist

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
