json.invitation do
  json.extract! @user, :name, :email
  json.organization { json.extract! @user.organization, :name, :slug }
end
