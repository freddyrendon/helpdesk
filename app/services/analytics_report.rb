# Help desk reporting for one organization, optionally narrowed to a team or an
# agent (the tickets' current team and assignee). Everything is aggregated in SQL.
#
# A range is whole calendar days, inclusive, in the organization's time zone.
# - created: tickets created in the range.
# - solved: tickets with solved_at in the range.
# - backlog: tickets unsolved now (new/open/pending/on_hold), whatever the range.
# - median_first_response_minutes: over tickets created in the range that have
#   first_responded_at.
# - median_resolution_minutes: solved_at - created_at, over tickets solved in the
#   range.
#   Both medians are wall-clock minutes, not business minutes.
# - sla_attainment_pct: met / (met + breached), over tickets created in the range
#   whose SLA is decided, by SlaCalculator's rules; nil when none is.
# - csat_avg, csat_responses: over tickets solved in the range that were rated.
# - by_agent: "assigned" counts tickets created in the range; "solved" and CSAT
#   use tickets solved in it. First responses count for the current assignee.
# - heatmap: tickets created in the range by local weekday (0 = Sunday) and hour;
#   empty cells are left out.
class AnalyticsReport
  class InvalidRange < StandardError; end

  DEFAULT_DAYS = 30
  MAX_DAYS = 366
  BACKLOG_STATUSES = %w[new open pending on_hold].freeze
  ISO_DATE = /\A\d{4}-\d{2}-\d{2}\z/

  # from and to are "YYYY-MM-DD" strings or blank. agent is listed in by_agent
  # even without activity.
  def initialize(organization, from: nil, to: nil, team: nil, agent: nil)
    @organization = organization
    @zone = ActiveSupport::TimeZone[organization.time_zone]
    @to = parse_date(to, "to") || @zone.today
    @from = parse_date(from, "from") || @to - (DEFAULT_DAYS - 1)
    raise InvalidRange, "from must not be after to" if @from > @to
    raise InvalidRange, "Date range must be at most #{MAX_DAYS} days" if (@to - @from) >= MAX_DAYS

    @agent = agent
    @tickets = organization.tickets
    @tickets = @tickets.where(team_id: team.id) if team
    @tickets = @tickets.where(assignee_id: agent.id) if agent
  end

  def call
    { summary: summary, series: { daily: daily }, backlog_by_status: backlog_by_status,
      by_agent: by_agent, heatmap: heatmap, by_category: by_category }
  end

  private
    def parse_date(value, name)
      return if value.blank?
      raise Date::Error unless value.is_a?(String) && value.match?(ISO_DATE)

      Date.iso8601(value)
    rescue Date::Error
      raise InvalidRange, "#{name} must be a date (YYYY-MM-DD)"
    end

    def range
      @range ||= @from.in_time_zone(@zone)...@to.next_day.in_time_zone(@zone)
    end

    def created
      @tickets.where(created_at: range)
    end

    def solved
      @tickets.where(solved_at: range)
    end

    def backlog
      @tickets.where(status: BACKLOG_STATUSES)
    end

    def responded
      created.where.not(first_responded_at: nil)
    end

    def rated
      solved.where.not(csat_score: nil)
    end

    def summary
      csat_avg, csat_responses = rated.pick(Arel.sql("AVG(tickets.csat_score)"), Arel.sql("COUNT(*)"))
      met, breached = SlaCalculator.outcome_counts(created)
      {
        created: created.count,
        solved: solved.count,
        backlog: backlog.count,
        median_first_response_minutes: round(responded.pick(median_minutes("first_responded_at")), 1),
        median_resolution_minutes: round(solved.pick(median_minutes("solved_at")), 1),
        sla_attainment_pct: (met + breached).positive? ? (met * 100.0 / (met + breached)).round(1) : nil,
        csat_avg: round(csat_avg, 2),
        csat_responses: csat_responses
      }
    end

    MEDIAN_MINUTES = {
      "first_responded_at" => "percentile_cont(0.5) WITHIN GROUP " \
                              "(ORDER BY EXTRACT(EPOCH FROM tickets.first_responded_at - tickets.created_at) / 60.0)",
      "solved_at" => "percentile_cont(0.5) WITHIN GROUP " \
                     "(ORDER BY EXTRACT(EPOCH FROM tickets.solved_at - tickets.created_at) / 60.0)"
    }.freeze

    def median_minutes(column)
      Arel.sql(MEDIAN_MINUTES.fetch(column))
    end

    def round(value, digits)
      value&.to_f&.round(digits)
    end

    # Columns hold UTC without a zone; this is the organization's wall-clock time.
    def local(column)
      Ticket.sanitize_sql([ "(tickets.#{column} AT TIME ZONE 'UTC') AT TIME ZONE ?", @zone.tzinfo.identifier ])
    end

    def daily
      created_counts = created.group(Arel.sql("(#{local('created_at')})::date")).count
      solved_counts = solved.group(Arel.sql("(#{local('solved_at')})::date")).count
      (@from..@to).map do |date|
        { date: date.iso8601, created: created_counts.fetch(date, 0), solved: solved_counts.fetch(date, 0) }
      end
    end

    def backlog_by_status
      counts = backlog.group(:status).count
      BACKLOG_STATUSES.map { |status| { status: status, count: counts.fetch(status, 0) } }
    end

    def by_agent
      assigned = created.where.not(assignee_id: nil).group(:assignee_id).count
      solved_counts = solved.where.not(assignee_id: nil).group(:assignee_id).count
      medians = responded.group(:assignee_id).pluck(:assignee_id, median_minutes("first_responded_at")).to_h
      csat = rated.group(:assignee_id).average(:csat_score)
      ids = assigned.keys | solved_counts.keys | Array(@agent&.id)

      @organization.users.where(id: ids).order(:name, :id).pluck(:id, :name).map do |id, name|
        { agent: { id: id, name: name }, assigned: assigned.fetch(id, 0), solved: solved_counts.fetch(id, 0),
          median_first_response_minutes: round(medians[id], 1), csat_avg: round(csat[id], 2) }
      end
    end

    def heatmap
      zone = @zone.tzinfo.identifier
      dow = Ticket.sanitize_sql([ "EXTRACT(DOW FROM (tickets.created_at AT TIME ZONE 'UTC') AT TIME ZONE ?)::int", zone ])
      hour = Ticket.sanitize_sql([ "EXTRACT(HOUR FROM (tickets.created_at AT TIME ZONE 'UTC') AT TIME ZONE ?)::int", zone ])
      created.group(Arel.sql(dow), Arel.sql(hour)).count.sort.map { |(day, at), count| { dow: day, hour: at, count: count } }
    end

    def by_category
      name = Arel.sql("COALESCE(categories.name, 'Uncategorized')")
      created.left_joins(:category).group(name).count
             .sort_by { |category, count| [ -count, category ] }
             .map { |category, count| { category: category, count: count } }
    end
end
