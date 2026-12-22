# Deny by default. Records must also belong to the user's organization, although
# controllers already return 404 for those by loading through Current.organization.
class ApplicationPolicy
  attr_reader :user, :record

  def initialize(user, record)
    @user = user
    @record = record
  end

  def index? = false
  def show? = false
  def create? = false
  def update? = false
  def destroy? = false

  private
    def same_organization?
      record.organization_id == user.organization_id
    end

  class Scope
    attr_reader :user, :scope

    def initialize(user, scope)
      @user = user
      @scope = scope
    end

    def resolve
      scope.none
    end

    private
      def organization_scope
        scope.where(organization_id: user.organization_id)
      end
  end
end
