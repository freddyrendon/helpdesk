# New tickets get SLA due dates; a priority change recomputes them from created_at.
Rails.application.config.to_prepare do
  TicketUpdater.hooks << lambda do |ticket, events, _actor|
    SlaCalculator.apply!(ticket) if events.any? { |event| %w[created priority_changed].include?(event.action) }
  end
end
