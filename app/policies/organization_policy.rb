# Staff read the organization's settings (time zone, business hours); only admins change them.
class OrganizationPolicy < ApplicationPolicy
  def show? = user.staff? && record.id == user.organization_id
  def update? = user.admin? && record.id == user.organization_id
end
