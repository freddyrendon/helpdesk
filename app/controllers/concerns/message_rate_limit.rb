# Replies can carry files, which are stored in the database. Both reply
# endpoints count against one limit per user.
module MessageRateLimit
  extend ActiveSupport::Concern

  included do
    rate_limit to: 30, within: 1.minute, only: :create, by: -> { Current.user.id }, scope: "messages",
               with: -> { render_error "rate_limited", :too_many_requests }
  end
end
