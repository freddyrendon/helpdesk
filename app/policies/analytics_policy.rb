# Staff see reports; the controller narrows agents to their own tickets.
class AnalyticsPolicy < ApplicationPolicy
  def show? = user.staff?
end
