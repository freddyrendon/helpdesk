# Applies the ticket queue's filter and sort params to a scope that is already
# authorized (policy_scope). Unknown values are ignored, never an error.
# Customers may only use the filters on fields they can see.
class TicketFilter
  SORTS = {
    "updated_desc" => "tickets.updated_at DESC, tickets.id DESC",
    "created_desc" => "tickets.created_at DESC, tickets.id DESC",
    "priority_desc" => "array_position(ARRAY['urgent','high','normal','low']::varchar[], tickets.priority), " \
                       "tickets.updated_at DESC, tickets.id DESC",
    # The earliest due time still running; tickets with none last.
    "due_asc" => "LEAST(CASE WHEN tickets.first_responded_at IS NULL AND tickets.solved_at IS NULL " \
                 "THEN tickets.first_response_due_at END, " \
                 "CASE WHEN tickets.solved_at IS NULL THEN tickets.resolution_due_at END) ASC NULLS LAST, " \
                 "tickets.id DESC"
  }.freeze
  DEFAULT_SORT = "updated_desc".freeze
  # Every param the queue understands; saved views may store only these.
  PARAM_KEYS = %w[status priority assignee_id team_id category_id requester_id tag sla created_from
                  created_to q sort].freeze
  CUSTOMER_FILTERS = %i[status priority category_id q created_from created_to sort].freeze

  def initialize(scope, params, user: Current.user)
    @scope = scope
    @params = params
    @user = user
  end

  def call
    relation = @scope
    filters.each { |name| relation = send(:"filter_#{name}", relation, @params[name]) if @params[name].present? }
    sort(relation)
  end

  private
    def filters
      all = %i[status priority assignee_id team_id category_id requester_id tag sla created_from created_to q]
      @user.staff? ? all : all & CUSTOMER_FILTERS
    end

    def filter_status(relation, value) = relation.where(status: list(value))
    def filter_priority(relation, value) = relation.where(priority: list(value))
    def filter_team_id(relation, value) = relation.where(team_id: nullable_id(value))
    def filter_category_id(relation, value) = relation.where(category_id: nullable_id(value))
    def filter_requester_id(relation, value) = relation.where(requester_id: value.to_s)
    def filter_sla(relation, value) = relation.with_sla_state(value)

    def filter_assignee_id(relation, value)
      relation.where(assignee_id: value == "me" ? @user.id : nullable_id(value))
    end

    def filter_tag(relation, value)
      relation.where(id: Tagging.joins(:tag).where(tags: { name: Tag.normalize(value) }).select(:ticket_id))
    end

    def filter_created_from(relation, value)
      (day = date(value)) ? relation.where(created_at: day.beginning_of_day..) : relation
    end

    def filter_created_to(relation, value)
      (day = date(value)) ? relation.where(created_at: ..day.end_of_day) : relation
    end

    def filter_q(relation, value)
      @user.staff? ? relation.search(value.to_s) : relation.customer_search(value.to_s)
    end

    # A search keeps its relevance order unless a sort is asked for.
    def sort(relation)
      key = @params[:sort].to_s
      return relation if !SORTS.key?(key) && @params[:q].present?

      relation.reorder(Arel.sql(SORTS.fetch(key, SORTS[DEFAULT_SORT])))
    end

    # Accepts status[]=a&status[]=b as well as status=a,b.
    def list(value)
      Array(value).flat_map { |item| item.to_s.split(",") }.map(&:strip)
    end

    def nullable_id(value)
      value == "none" ? nil : value.to_s
    end

    # Calendar dates in the organization's time zone.
    def date(value)
      Date.iso8601(value.to_s).in_time_zone(time_zone)
    rescue Date::Error
      nil
    end

    def time_zone
      ActiveSupport::TimeZone[@user.organization.time_zone] || Time.zone
    end
end
