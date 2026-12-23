# Role matrix: leads view automation rules, admins edit them.
class AutomationRulePolicy < ApplicationPolicy
  def index? = user.lead_or_admin?
  def show? = user.lead_or_admin? && same_organization?
  def create? = user.admin? && same_organization?
  def update? = create?
  def destroy? = create?
  def reorder? = user.admin?

  class Scope < ApplicationPolicy::Scope
    def resolve
      user.lead_or_admin? ? organization_scope : scope.none
    end
  end
end
