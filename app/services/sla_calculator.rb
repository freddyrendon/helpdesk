# Business-hours SLA math. Targets are business minutes counted inside the
# organization's business_hours ({"mon" => ["09:00", "17:00"], "sat" => nil, ...};
# a missing or nil day is closed), in its time zone. Due dates are stored in UTC.
#
# State is "breached" when a target was missed (even if met late since),
# "due_soon" when an unmet target has less than DUE_SOON or less than
# DUE_SOON_FRACTION of its window left, "met" when every target was met, and "ok"
# otherwise (including tickets without targets). "Left" and "window" are wall-clock
# durations (due date minus now / minus created_at), not business minutes, so the
# SQL filter can compute them. A consequence: closed hours count towards both, so
# a ticket created Friday afternoon and due Monday morning can turn "due_soon"
# during the weekend once less than a quarter of that wall-clock window is left.
class SlaCalculator
  # No due date within MAX_DAYS: business hours open nowhere, or too briefly for the target.
  class Unreachable < StandardError; end

  DAYS = %w[sun mon tue wed thu fri sat].freeze
  DUE_SOON = 60.minutes
  DUE_SOON_FRACTION = 0.25
  # Bounds the search: hours as narrow as one minute a week would otherwise loop for years.
  MAX_DAYS = 3660

  class << self
    def add_business_minutes(organization, from_time, minutes)
      zone = ActiveSupport::TimeZone[organization.time_zone]
      cursor = from_time.in_time_zone(zone)
      remaining = minutes.to_i * 60
      date = cursor.to_date

      MAX_DAYS.times do
        opens, closes = open_interval(organization.business_hours, date, zone)
        if opens && cursor < closes
          cursor = opens if cursor < opens
          available = closes - cursor
          return cursor + remaining if remaining <= available

          remaining -= available
        end
        date = date.next_day
      end
      raise Unreachable, "#{organization.slug}: #{minutes} business minutes do not fit in #{MAX_DAYS} days"
    end

    # Sets the policy and due dates for the ticket's priority, counted from created_at.
    # Never raises for configuration: no policy, or a target the business hours cannot
    # reach, leaves that due date nil (it runs inside the ticket's transaction).
    def apply!(ticket)
      policy = ticket.organization.sla_policies.find_by(priority: ticket.priority)
      start = ticket.created_at || Time.current
      ticket.update_columns(
        sla_policy_id: policy&.id,
        first_response_due_at: policy && due_at(ticket, start, policy.first_response_minutes),
        resolution_due_at: policy && due_at(ticket, start, policy.resolution_minutes),
        updated_at: Time.current
      )
      ticket
    end

    def state(ticket, now: Time.current)
      targets = targets(ticket).select { |due, _done| due }
      return "ok" if targets.empty?
      return "breached" if targets.any? { |due, done| due < (done || now) }
      return "due_soon" if targets.any? { |due, done| done.nil? && due_soon?(ticket.created_at, due, now) }

      targets.all? { |_due, done| done } ? "met" : "ok"
    end

    # The SQL twin of #state, for filtering by "breached", "due_soon" or "ok"
    # ("ok" includes "met").
    def where_state(relation, state, now)
      condition = case state.to_s
      when "breached" then BREACHED_SQL
      when "due_soon" then "NOT #{BREACHED_SQL} AND #{DUE_SOON_SQL}"
      when "ok" then "NOT #{BREACHED_SQL} AND NOT #{DUE_SOON_SQL}"
      else return relation
      end
      relation.where(condition, now: now, soon: DUE_SOON.to_i, fraction: DUE_SOON_FRACTION)
    end

    # [met, breached] counts for a relation, by #state's rules, in one query.
    def outcome_counts(relation, now = Time.current)
      met, breached = [ "NOT #{BREACHED_SQL} AND #{MET_SQL}", BREACHED_SQL ].map do |condition|
        Arel.sql("COUNT(*) FILTER (WHERE #{relation.klass.sanitize_sql([ condition, { now: now } ])})")
      end
      relation.pick(met, breached)
    end

    private
      def due_at(ticket, start, minutes)
        add_business_minutes(ticket.organization, start, minutes)
      rescue Unreachable => error
        Rails.logger.warn("SLA due date skipped for ticket #{ticket.id}: #{error.message}")
        nil
      end

      # [due, done] for first response and resolution. A solved ticket needs no first response.
      def targets(ticket)
        [ [ ticket.first_response_due_at, ticket.first_responded_at || ticket.solved_at ],
          [ ticket.resolution_due_at, ticket.solved_at ] ]
      end

      def due_soon?(created_at, due, now)
        window = created_at ? due - created_at : 0
        due - now < [ DUE_SOON.to_f, window * DUE_SOON_FRACTION ].max
      end

      def open_interval(hours, date, zone)
        opens, closes = hours[DAYS[date.wday]]
        return unless opens && closes

        [ zone.local(date.year, date.month, date.day, *opens.split(":").map(&:to_i)),
          zone.local(date.year, date.month, date.day, *closes.split(":").map(&:to_i)) ]
      end
  end

  FIRST_RESPONSE_DONE = "COALESCE(tickets.first_responded_at, tickets.solved_at)".freeze
  BREACHED_SQL = <<~SQL.squish.freeze
    (COALESCE(tickets.first_response_due_at < COALESCE(#{FIRST_RESPONSE_DONE}, CAST(:now AS timestamp)), false)
     OR COALESCE(tickets.resolution_due_at < COALESCE(tickets.solved_at, CAST(:now AS timestamp)), false))
  SQL
  # With BREACHED_SQL false: the ticket has targets and each one is done.
  MET_SQL = <<~SQL.squish.freeze
    (num_nonnulls(tickets.first_response_due_at, tickets.resolution_due_at) > 0
     AND (tickets.first_response_due_at IS NULL OR #{FIRST_RESPONSE_DONE} IS NOT NULL)
     AND (tickets.resolution_due_at IS NULL OR tickets.solved_at IS NOT NULL))
  SQL
  # Mirrors due_soon?: seconds left < GREATEST(60 minutes, a quarter of the window).
  DUE_SOON_SQL = <<~SQL.squish.freeze
    COALESCE((#{FIRST_RESPONSE_DONE} IS NULL
              AND EXTRACT(EPOCH FROM tickets.first_response_due_at - CAST(:now AS timestamp))
                  < GREATEST(:soon, :fraction * EXTRACT(EPOCH FROM tickets.first_response_due_at - tickets.created_at)))
             OR (tickets.solved_at IS NULL
                 AND EXTRACT(EPOCH FROM tickets.resolution_due_at - CAST(:now AS timestamp))
                     < GREATEST(:soon, :fraction * EXTRACT(EPOCH FROM tickets.resolution_due_at - tickets.created_at))),
             false)
  SQL
end
