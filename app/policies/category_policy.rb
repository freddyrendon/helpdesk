# Everyone picks a category when opening a ticket; only admins change them.
class CategoryPolicy < ApplicationPolicy
  def index? = true
  def create? = user.admin? && same_organization?
  def update? = create?
  def destroy? = create?

  class Scope < ApplicationPolicy::Scope
    def resolve = organization_scope
  end
end
