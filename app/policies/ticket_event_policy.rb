# The audit log: leads view it, admins too (role matrix).
class TicketEventPolicy < ApplicationPolicy
  def index? = user.lead_or_admin?

  class Scope < ApplicationPolicy::Scope
    # Events have no organization_id; the caller loads them through Current.organization.
    def resolve
      user.lead_or_admin? ? scope : scope.none
    end
  end
end
