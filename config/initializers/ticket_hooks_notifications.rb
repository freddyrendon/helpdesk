# Ticket changes push live updates and notify people once their transaction
# commits (TicketActivity); SLA breaches notify too (SlaBreachJob announces them).
Rails.application.config.to_prepare do
  TicketUpdater.hooks << ->(ticket, events, actor) { TicketActivity.record(ticket, events, actor) }
end

ActiveSupport::Notifications.subscribe("sla.breached") do |_name, _start, _finish, _id, payload|
  NotifyJob.perform_later(payload[:ticket].id, [ payload[:event].id ])
rescue StandardError => e
  # Never fail the breach check itself.
  Rails.error.report(e, context: { subscriber: "sla.breached" })
end
