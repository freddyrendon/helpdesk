# AI assist is for staff. Which ticket they may use it on follows TicketPolicy's scope.
class AiPolicy < ApplicationPolicy
  def use? = user.staff?
end
