class Organization < ApplicationRecord
  # The database cascades these too, so bulk deletes (sandbox purge) stay consistent.
  # Tickets go before users: they reference their requesters.
  has_many :tickets, dependent: :delete_all
  # Read-only (the audit log); events are deleted with their tickets.
  has_many :ticket_events, through: :tickets, source: :events
  has_many :teams, dependent: :delete_all
  has_many :saved_views, dependent: :delete_all
  has_many :canned_responses, dependent: :delete_all
  has_many :categories, -> { order(:position, :id) }, dependent: :delete_all, inverse_of: :organization
  has_many :tags, dependent: :delete_all
  has_many :sla_policies, dependent: :delete_all
  has_many :automation_rules, dependent: :delete_all
  has_many :outbound_emails, dependent: :delete_all
  has_many :notifications, dependent: :delete_all
  has_many :kb_articles, dependent: :delete_all
  has_many :kb_categories, dependent: :delete_all
  has_many :users, dependent: :delete_all

  # Organizations with a public portal; the demo template has none.
  scope :with_portal, -> { where(template: false) }

  before_validation :assign_slug, on: :create

  SLUG_ATTEMPTS = 3
  WEEKDAYS = %w[mon tue wed thu fri sat sun].freeze
  CLOCK_TIME = /\A([01]\d|2[0-3]):[0-5]\d\z/

  validates :name, presence: true
  # Uniqueness is left to the database index; see create_with_unique_slug!.
  validates :slug, presence: true
  validates :brand_color, format: { with: /\A#\h{6}\z/, message: "must be a hex color like #2563eb" }, allow_nil: true
  validate :time_zone_must_exist
  validate :business_hours_must_be_well_formed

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
  def install_defaults!
    SlaPolicy::DEFAULTS.each do |priority, minutes|
      sla_policies.find_or_create_by!(priority: priority) { |policy| policy.assign_attributes(minutes) }
    end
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

    # {"mon" => ["09:00", "17:00"], "sat" => nil, ...}: weekday keys only, each
    # closed (nil or absent) or an opening and a later closing time; one day open.
    def business_hours_must_be_well_formed
      hours = business_hours
      valid = hours.is_a?(Hash) && (hours.keys - WEEKDAYS).empty? &&
              hours.values.all? { |day| day.nil? || valid_day?(day) } && hours.values.any?
      errors.add(:business_hours, "must give each weekday nil or an opening and a later closing time (HH:MM), " \
                                  "with at least one day open") unless valid
    end

    def valid_day?(day)
      day.is_a?(Array) && day.size == 2 && day.all? { |time| time.is_a?(String) && time.match?(CLOCK_TIME) } &&
        day.first < day.last
    end

    def time_zone_must_exist
      errors.add(:time_zone, "is not a known time zone") unless ActiveSupport::TimeZone[time_zone.to_s]
    end
end
