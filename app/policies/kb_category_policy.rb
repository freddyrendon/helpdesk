# Staff see the help center's categories; leads and admins arrange them.
class KbCategoryPolicy < ApplicationPolicy
  def index? = user.staff?
  def create? = user.lead_or_admin? && same_organization?
  def update? = create?
  def destroy? = create?

  class Scope < ApplicationPolicy::Scope
    def resolve
      user.staff? ? organization_scope : scope.none
    end
  end
end
