# Automation rules run when a ticket is created or its fields or tags change.
Rails.application.config.to_prepare do
  TicketUpdater.hooks << lambda do |ticket, events, _actor|
    trigger = AutomationRunner.trigger_for(events)
    AutomationRunner.run(ticket, trigger) if trigger
  end
end
