json.user { json.partial! "api/v1/users/user", user: Current.user }
json.organization { json.partial! "api/v1/organizations/organization", organization: Current.organization }
json.abilities Current.user.abilities
