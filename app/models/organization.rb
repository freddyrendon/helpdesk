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
  before_validation :normalize_time_zone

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

  # Whether strangers may create workspaces (POST /registrations). Off in
  # production unless asked for: real organizations have no storage budget.
  def self.signups_enabled?
    ENV.fetch("ALLOW_SIGNUPS") { Rails.env.production? ? "false" : "true" } == "true"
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

  # "+sb<hex>" for a demo sandbox (slug acme-<hex>), the suffix SandboxCloner
  # gives its users' emails; nil for any other organization.
  def sandbox_email_suffix
    hex = slug.to_s[/-(\h{6})\z/, 1] if sandbox?
    "+sb#{hex}" if hex
  end

  # Deletes the organization and everything in it with bulk deletes in
  # dependency order, no callbacks: a demo sandbox has thousands of rows.
  # The row is locked first; with a block, it is purged only if the block,
  # given the locked organization, says so (it may have been used meanwhile).
  # Once committed, its users' sockets are closed and blobs only its messages
  # used are purged; blobs shared with the template (or anyone else) stay.
  # Returns whether it was purged.
  def purge!
    signed_in = nil
    blob_ids = transaction do
      locked = self.class.lock.find_by(id: id)
      next unless locked && (!block_given? || yield(locked))

      signed_in = users.where(id: Session.select(:user_id)).to_a
      delete_everything
    end
    return false unless blob_ids

    disconnect(signed_in)
    ActiveStorage::Blob.where(id: blob_ids).where.not(id: ActiveStorage::Attachment.select(:blob_id))
                       .find_each(&:purge_later)
    true
  end

  private
    # Returns the ids of the blobs its attachments used.
    def delete_everything
      ticket_ids = tickets.select(:id)
      attachments = ActiveStorage::Attachment.where(
        record_type: TicketMessage.name, record_id: TicketMessage.where(ticket_id: ticket_ids).select(:id)
      )
      attachments.distinct.pluck(:blob_id).tap do
        attachments.delete_all
        Session.where(user_id: users.select(:id)).delete_all
        notifications.delete_all
        ArticleVote.where(kb_article_id: kb_articles.select(:id)).delete_all
        [ Tagging, TicketEvent, TicketMessage ].each { |model| model.where(ticket_id: ticket_ids).delete_all }
        tickets.delete_all
        TeamMembership.where(team_id: teams.select(:id)).delete_all
        [ kb_articles, kb_categories, canned_responses, saved_views, automation_rules, tags, categories, teams,
          sla_policies, outbound_emails, users ].each(&:delete_all)
        self.class.where(id: id).delete_all
      end
    end

    # Sockets opened with a session that is now gone; reconnecting fails.
    def disconnect(users)
      users.each do |user|
        user.disconnect_cable
      rescue StandardError => error
        Rails.error.report(error, handled: true, context: { organization_id: id, user_id: user.id })
      end
    end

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

    # Rails zone names ("Hawaii") are accepted, but the SPA's Intl needs IANA
    # ones. An unknown name is left for the validation to reject.
    def normalize_time_zone
      identifier = ActiveSupport::TimeZone[time_zone.to_s]&.tzinfo&.identifier
      self.time_zone = identifier if identifier
    end

    def time_zone_must_exist
      errors.add(:time_zone, "is not a known time zone") unless ActiveSupport::TimeZone[time_zone.to_s]
    end
end
