class Ticket < ApplicationRecord
  include TenantScoped

  STATUSES = %w[new open pending on_hold solved closed].freeze
  PRIORITIES = %w[low normal high urgent].freeze
  CHANNELS = %w[web email phone chat].freeze
  CUSTOMER_PRIORITIES = %w[low normal high].freeze
  # Statuses a ticket can leave by a customer reply.
  REOPENABLE = %w[pending solved].freeze
  CSAT_COMMENT_LIMIT = 1000

  belongs_to :requester, class_name: "User"
  belongs_to :assignee, class_name: "User", optional: true
  belongs_to :team, optional: true
  belongs_to :category, optional: true
  belongs_to :sla_policy, optional: true

  has_many :messages, class_name: "TicketMessage", dependent: :delete_all
  has_many :public_messages, -> { visible_to_customers }, class_name: "TicketMessage"
  has_many :events, class_name: "TicketEvent", dependent: :delete_all
  has_many :taggings, dependent: :delete_all
  has_many :tags, through: :taggings

  enum :status, STATUSES.index_by(&:itself), default: "new", validate: true, prefix: true
  enum :priority, PRIORITIES.index_by(&:itself), default: "normal", validate: true, prefix: true
  enum :channel, CHANNELS.index_by(&:itself), default: "web", validate: true, prefix: true

  # Stored search documents (see the migration): search_vector for staff,
  # public_search_vector (no internal notes) for customers. Kept current by
  # the callbacks below and on TicketMessage and User.
  self.ignored_columns += %w[search_vector public_search_vector]
  # A tsvector may not pass 1 MB, so only this much of a thread, newest first, is indexed.
  SEARCHED_THREAD_CHARS = 100_000
  SEARCH_VECTOR_SQL = <<~SQL.squish.freeze
    UPDATE tickets SET
      search_vector = setweight(to_tsvector('english', subject), 'A')
        || setweight(to_tsvector('english', description), 'B')
        || setweight(to_tsvector('english', users.name || ' ' || users.email), 'B')
        || setweight(to_tsvector('english', COALESCE((SELECT left(string_agg(body, ' ' ORDER BY ticket_messages.id DESC), #{SEARCHED_THREAD_CHARS}) FROM ticket_messages
                                                      WHERE ticket_id = tickets.id), '')), 'C'),
      public_search_vector = setweight(to_tsvector('english', subject), 'A')
        || setweight(to_tsvector('english', description), 'B')
        || setweight(to_tsvector('english', COALESCE((SELECT left(string_agg(body, ' ' ORDER BY ticket_messages.id DESC), #{SEARCHED_THREAD_CHARS}) FROM ticket_messages
                                                      WHERE ticket_id = tickets.id AND NOT internal), '')), 'C')
    FROM users WHERE users.id = tickets.requester_id AND tickets.id IN (:ids)
  SQL

  # Every word must match, each as a prefix ("print" finds "printer").
  scope :search, ->(query) {
    full_text(query) do |tsquery|
      where("tickets.search_vector @@ to_tsquery('english', ?)", tsquery)
        .order(Arel.sql(sanitize_sql_array([ "ts_rank(tickets.search_vector, to_tsquery('english', ?)) DESC", tsquery ])))
    end
  }
  # Customers must not find their tickets through words that only appear in internal notes.
  scope :customer_search, ->(query) {
    full_text(query) do |tsquery|
      where("tickets.public_search_vector @@ to_tsquery('english', ?)", tsquery)
        .order(Arel.sql(sanitize_sql_array([ "ts_rank(tickets.public_search_vector, to_tsquery('english', ?)) DESC",
                                             tsquery ])))
    end
  }

  # Yields a to_tsquery string built only from the query's words, or matches nothing.
  def self.full_text(query)
    terms = query.to_s.scan(/[[:alnum:]]+/).first(10)
    return none if terms.empty?

    yield(terms.map { |term| "#{term}:*" }.join(" & ")).order(id: :desc)
  end

  def self.refresh_search_vectors(ids)
    ids = Array(ids)
    connection.exec_update(sanitize_sql([ SEARCH_VECTOR_SQL, { ids: ids } ]), "Ticket Search Vectors") if ids.any?
  end

  before_validation :assign_number, on: :create
  before_save :stamp_status_times, if: :will_save_change_to_status?
  after_save :refresh_search_vector, if: -> { saved_change_to_subject? || saved_change_to_description? ||
                                             saved_change_to_requester_id? }

  validates :subject, presence: true, length: { maximum: 200 }
  validates :description, presence: true, length: { maximum: TEXT_LIMIT }
  validates :csat_score, inclusion: { in: 1..5 }, allow_nil: true
  # Checked on change only, so a later role change or deactivation never locks old tickets.
  validate :requester_is_a_customer, if: :will_save_change_to_requester_id?
  validate :assignee_is_active_staff, if: :will_save_change_to_assignee_id?

  # Filters by SlaCalculator state: "breached", "due_soon" or "ok" (which includes "met").
  def self.with_sla_state(state, now = Time.current)
    SlaCalculator.where_state(all, state, now)
  end

  # "ok" | "due_soon" | "breached" | "met"; see SlaCalculator.
  def sla_state(now = Time.current)
    SlaCalculator.state(self, now: now)
  end

  # 1..5 given as an integer or a digit; nil for anything else (no rounding).
  def self.parse_csat_score(value)
    value.to_s.match?(/\A[1-5]\z/) ? value.to_s.to_i : nil
  end

  def to_param
    number.to_s
  end

  private
    def refresh_search_vector
      self.class.refresh_search_vectors(id)
    end

    def assign_number
      self.number ||= organization&.next_ticket_number!
    end

    def stamp_status_times
      now = Time.current
      case status
      when "solved"
        self.solved_at = now
        self.closed_at = nil
      when "closed"
        self.solved_at ||= now
        self.closed_at = now
      else
        self.solved_at = self.closed_at = nil
      end
    end

    def requester_is_a_customer
      errors.add(:requester, "must be a customer") if requester && !requester.customer?
    end

    def assignee_is_active_staff
      return if assignee.nil? || (assignee.staff? && assignee.active?)

      errors.add(:assignee, "must be an active staff member")
    end
end
