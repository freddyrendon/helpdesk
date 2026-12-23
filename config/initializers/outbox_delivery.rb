# Production delivers mail to the in-app outbox (lib/outbox_delivery.rb).
# Registered in to_prepare so code reloading keeps the current class.
Rails.application.config.to_prepare do
  ActionMailer::Base.add_delivery_method :outbox, OutboxDelivery
end
