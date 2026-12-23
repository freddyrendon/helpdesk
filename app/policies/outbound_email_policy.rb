# The outbox: leads view it, admins too (role matrix).
class OutboundEmailPolicy < ApplicationPolicy
  def index? = user.lead_or_admin?

  class Scope < ApplicationPolicy::Scope
    def resolve
      user.lead_or_admin? ? organization_scope : scope.none
    end
  end
end
