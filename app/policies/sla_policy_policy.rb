# Role matrix: leads view SLA policies, admins edit them.
class SlaPolicyPolicy < ApplicationPolicy
  def index? = user.lead_or_admin?
  def update? = user.admin? && same_organization?

  class Scope < ApplicationPolicy::Scope
    def resolve
      user.lead_or_admin? ? organization_scope : scope.none
    end
  end
end
