# The outbox: leads view it, admins too (role matrix). Invitation and password
# reset emails can take over the account they are for, so only admins see them.
class OutboundEmailPolicy < ApplicationPolicy
  def index? = user.lead_or_admin?

  class Scope < ApplicationPolicy::Scope
    def resolve
      return scope.none unless user.lead_or_admin?
      return organization_scope if user.admin?

      organization_scope.where(mailer_action: nil)
                        .or(organization_scope.where.not("mailer_action LIKE 'account_mailer#%'"))
    end
  end
end
