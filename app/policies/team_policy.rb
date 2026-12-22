# Staff read teams (for assignment and filters); only admins change them.
class TeamPolicy < ApplicationPolicy
  def index? = user.staff?
  def show? = user.staff? && same_organization?
  def create? = user.admin? && same_organization?
  def update? = create?
  def destroy? = create?

  class Scope < ApplicationPolicy::Scope
    def resolve
      user.staff? ? organization_scope : scope.none
    end
  end
end
