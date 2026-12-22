# Hooks registered by one example (or by a feature under test) never leak into the next.
RSpec.configure do |config|
  config.around do |example|
    TicketUpdater.with_hooks(TicketUpdater.hooks.dup) { example.run }
  end
end
