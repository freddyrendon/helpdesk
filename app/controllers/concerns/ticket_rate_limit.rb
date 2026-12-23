# Both ticket creation endpoints (staff and portal) count against one limit per user.
module TicketRateLimit
  extend ActiveSupport::Concern

  included do
    rate_limit to: 10, within: 1.minute, only: :create, by: -> { Current.user.id }, scope: "tickets",
               with: -> { render_error "rate_limited", :too_many_requests }
  end
end
