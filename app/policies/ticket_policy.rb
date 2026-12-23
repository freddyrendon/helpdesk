# Customers see their own tickets; staff see the organization's. Changing a
# ticket's fields follows the role matrix: agents may change tickets that are
# theirs or unassigned (and assign only to themselves), leads and admins any.
class TicketPolicy < ApplicationPolicy
  def index? = true
  def create? = true
  def show? = same_organization? && (user.staff? || record.requester_id == user.id)
  def events? = staff?
  def bulk? = user.staff?
  # Satisfaction is the requester's to give.
  def rate? = user.customer? && same_organization? && record.requester_id == user.id

  def update?
    return false unless staff?

    user.lead_or_admin? || record.assignee_id.nil? || record.assignee_id == user.id
  end

  def assign_to?(assignee_id)
    user.lead_or_admin? || assignee_id.nil? || assignee_id.to_i == user.id
  end

  private
    def staff?
      user.staff? && same_organization?
    end

  class Scope < ApplicationPolicy::Scope
    def resolve
      user.staff? ? organization_scope : organization_scope.where(requester_id: user.id)
    end
  end
end
