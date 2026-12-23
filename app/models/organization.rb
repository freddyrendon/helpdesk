class Organization < ApplicationRecord
  # The database cascades these too, so bulk deletes (sandbox purge) stay consistent.
  # Tickets go before users: they reference their requesters.
  has_many :tickets, dependent: :delete_all
  has_many :teams, dependent: :delete_all
  has_many :saved_views, dependent: :delete_all
  has_many :canned_responses, dependent: :delete_all
  has_many :categories, -> { order(:position, :id) }, dependent: :delete_all, inverse_of: :organization
  has_many :tags, dependent: :delete_all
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

  # Extension point, called once when an organization registers; safe to call again.
  # SLA policy defaults are added here by the SLA feature.
  def install_defaults!
    Category::DEFAULTS.each_with_index do |attributes, position|
      categories.find_or_create_by!(name: attributes[:name]) do |category|
        category.color = attributes[:color]
        category.position = position
      end
    end
  end

  # Takes the next ticket number. The UPDATE holds the row lock until the
  # caller's transaction ends, so concurrent tickets get distinct numbers.
  def next_ticket_number!
    sql = "UPDATE organizations SET ticket_sequence = ticket_sequence + 1 WHERE id = $1 RETURNING ticket_sequence"
    self.class.connection.select_value(sql, "Organization Ticket Number", [ id ]).tap do |number|
      self.ticket_sequence = number
      clear_attribute_change(:ticket_sequence)
    end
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
