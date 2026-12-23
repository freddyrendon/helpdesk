# Staff help center authoring: agents write drafts (anyone's), leads and admins
# publish, edit what is published, choose slugs and delete. Readers use the
# public portal, which needs no policy.
class KbArticlePolicy < ApplicationPolicy
  def index? = user.staff?
  def create? = staff?
  def show? = staff?
  def publish? = staff? && user.lead_or_admin?
  def destroy? = publish?

  # Asked of the article as stored, before the changes are assigned.
  def update?
    staff? && (user.lead_or_admin? || record.status_in_database != "published")
  end

  private
    def staff?
      user.staff? && same_organization?
    end

  class Scope < ApplicationPolicy::Scope
    def resolve
      user.staff? ? organization_scope : scope.none
    end
  end
end
