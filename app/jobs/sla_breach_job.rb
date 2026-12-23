# Runs every 5 minutes (config/recurring.yml). Records one sla_breached event per
# ticket per missed target ("first_response" or "resolution") and announces it as
# "sla.breached" (payload ticket:, kind:, event:) for notifications. A unique
# index makes the event idempotent even if runs overlap.
class SlaBreachJob < ApplicationJob
  queue_as :default

  KINDS = {
    "first_response" => [ :first_response_due_at, "COALESCE(tickets.first_responded_at, tickets.solved_at)" ],
    "resolution" => [ :resolution_due_at, "tickets.solved_at" ]
  }.freeze

  def perform(now: Time.current)
    KINDS.each do |kind, (due_column, done_sql)|
      breached(kind, due_column, done_sql, now).find_each { |ticket| record(ticket, kind) }
    end
  end

  private
    def breached(kind, due_column, done_sql, now)
      recorded = TicketEvent.select(1).where(action: "sla_breached").where("ticket_events.ticket_id = tickets.id")
                            .where("ticket_events.data->>'kind' = ?", kind)
      # The demo template's breaches are part of its data; sandboxes cloned from it are live.
      Ticket.joins(:organization).where(organizations: { template: false })
            .where("tickets.#{due_column} < COALESCE(#{done_sql}, CAST(? AS timestamp))", now)
            .where("NOT EXISTS (?)", recorded)
    end

    def record(ticket, kind)
      event = TicketEvent.create!(ticket: ticket, action: "sla_breached", data: { kind: kind })
      ActiveSupport::Notifications.instrument("sla.breached", ticket: ticket, kind: kind, event: event)
    rescue ActiveRecord::RecordNotUnique
      nil # an overlapping run recorded it first
    end
end
