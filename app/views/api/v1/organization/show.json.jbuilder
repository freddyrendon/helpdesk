json.organization do
  json.partial! "api/v1/organizations/organization", organization: @organization
  json.business_hours Organization::WEEKDAYS.index_with { |day| @organization.business_hours[day] }
end
