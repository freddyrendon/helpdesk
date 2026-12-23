# Switching persona is only for demo visitors, inside their own sandbox.
class DemoPolicy < ApplicationPolicy
  def switch? = user.organization.sandbox?
end
