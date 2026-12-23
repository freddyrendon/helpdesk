# Staff use shared records and their own; only leads and admins write shared ones.
class SharedOrPersonalPolicy < ApplicationPolicy
  def index? = user.staff?
  def show? = user.staff? && same_organization? && (record.shared? || own?)
  def create? = user.staff? && same_organization? && (record.shared? ? user.lead_or_admin? : own?)
  def update? = create?
  def destroy? = create?

  private
    def own?
      record.user_id == user.id
    end

  class Scope < ApplicationPolicy::Scope
    def resolve
      user.staff? ? organization_scope.visible_to(user) : scope.none
    end
  end
end
