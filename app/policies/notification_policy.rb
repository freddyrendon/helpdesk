# Everyone has an inbox; it only ever holds their own notifications.
class NotificationPolicy < ApplicationPolicy
  def index? = true
  def read? = true

  class Scope < ApplicationPolicy::Scope
    def resolve
      organization_scope.where(user_id: user.id)
    end
  end
end
