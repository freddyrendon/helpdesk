class Ticket < ApplicationRecord
  include TenantScoped

  STATUSES = %w[new open pending on_hold solved closed].freeze
  PRIORITIES = %w[low normal high urgent].freeze
  CHANNELS = %w[web email phone chat].freeze
  CUSTOMER_PRIORITIES = %w[low normal high].freeze
  # Statuses a ticket can leave by a customer reply.
  REOPENABLE = %w[pending solved].freeze
  DUE_SOON = 60.minutes

  belongs_to :requester, class_name: "User"
  belongs_to :assignee, class_name: "User", optional: true
  belongs_to :team, optional: true
  belongs_to :category, optional: true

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
  SEARCH_VECTOR_SQL = <<~SQL.squish.freeze
    UPDATE tickets SET
      search_vector = setweight(to_tsvector('english', subject), 'A')
        || setweight(to_tsvector('english', description), 'B')
        || setweight(to_tsvector('english', users.name || ' ' || users.email), 'B')
        || setweight(to_tsvector('english', COALESCE((SELECT string_agg(body, ' ') FROM ticket_messages
                                                      WHERE ticket_id = tickets.id), '')), 'C'),
      public_search_vector = setweight(to_tsvector('english', subject), 'A')
        || setweight(to_tsvector('english', description), 'B')
        || setweight(to_tsvector('english', COALESCE((SELECT string_agg(body, ' ') FROM ticket_messages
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
  validates :csat_score, inclusion: { in: 1..5 }, allow_nil: true
  # Checked on change only, so a later role change or deactivation never locks old tickets.
  validate :requester_is_a_customer, if: :will_save_change_to_requester_id?
  validate :assignee_is_active_staff, if: :will_save_change_to_assignee_id?

  # SQL twin of #sla_state, for filtering. Task 6 replaces both with SlaCalculator.
  def self.with_sla_state(state, now = Time.current)
    breached = <<~SQL.squish
      (COALESCE(tickets.first_response_due_at < COALESCE(tickets.first_responded_at, tickets.solved_at, :now), false)
       OR COALESCE(tickets.resolution_due_at < COALESCE(tickets.solved_at, :now), false))
    SQL
    due_soon = <<~SQL.squish
      COALESCE((tickets.first_responded_at IS NULL AND tickets.solved_at IS NULL
                AND tickets.first_response_due_at <= :soon)
               OR (tickets.solved_at IS NULL AND tickets.resolution_due_at <= :soon), false)
    SQL
    condition = case state.to_s
    when "breached" then breached
    when "due_soon" then "NOT #{breached} AND #{due_soon}"
    when "ok" then "NOT #{breached} AND NOT #{due_soon}"
    else return all
    end
    where(condition, now: now, soon: now + DUE_SOON)
  end

  # "ok" | "due_soon" | "breached" | "met", from the due-date columns.
  def sla_state(now = Time.current)
    first_response_done = first_responded_at || solved_at
    targets = [ [ first_response_due_at, first_response_done ], [ resolution_due_at, solved_at ] ]
              .select { |due, _done| due }
    return "ok" if targets.empty?
    return "breached" if targets.any? { |due, done| due < (done || now) }
    return "due_soon" if targets.any? { |due, done| done.nil? && due <= now + DUE_SOON }

    first_response_done && (resolution_due_at.nil? || solved_at) ? "met" : "ok"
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
