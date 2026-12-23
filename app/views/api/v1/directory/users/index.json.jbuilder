# Agents get what a picker needs; leads and admins the same fields as the users list.
full = Current.user.lead_or_admin?
json.users @users do |user|
  if full
    json.partial! "api/v1/users/user", user: user
  else
    json.extract! user, :id, :name, :email, :role, :avatar_color, :active, :handle
  end
end
json.meta do
  json.page @pagy.page
  json.pages @pagy.pages
  json.count @pagy.count
end
