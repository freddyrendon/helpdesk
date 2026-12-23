# Staff view automation rules, admins edit them.
class AutomationRulePolicy < ApplicationPolicy
  def index? = user.staff?
  def show? = user.staff? && same_organization?
  def create? = user.admin? && same_organization?
  def update? = create?
  def destroy? = create?
  def reorder? = user.admin?

  class Scope < ApplicationPolicy::Scope
    def resolve
      user.staff? ? organization_scope : scope.none
    end
  end
end
