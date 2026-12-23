class UserPolicy < ApplicationPolicy
  def index? = user.lead_or_admin?
  def show? = user.lead_or_admin? && same_organization?
  def create? = user.admin? && same_organization?
  def update? = user.admin? && same_organization?
  def deactivate? = update?
  def resend_invite? = update?
  # The people pickers: any staff role.
  def directory? = user.staff?

  # Every signed-in user may read their own profile.
  def me? = record == user

  class Scope < ApplicationPolicy::Scope
    def resolve
      user.lead_or_admin? ? organization_scope : scope.none
    end
  end

  class DirectoryScope < ApplicationPolicy::Scope
    def resolve
      user.staff? ? organization_scope : scope.none
    end
  end
end
