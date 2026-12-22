# Record is a TicketMessage; access follows its ticket. Customers never get
# internal notes, and cannot reply once a ticket is closed.
class TicketMessagePolicy < ApplicationPolicy
  def create?
    return false unless TicketPolicy.new(user, record.ticket).show?

    user.staff? || (!record.internal? && !record.ticket.status_closed?)
  end

  class Scope < ApplicationPolicy::Scope
    def resolve
      user.staff? ? scope.all : scope.visible_to_customers
    end
  end
end
