json.extract! message, :id, :body, :internal, :created_at
# Pass `staff:` when rendering outside a request (broadcasts).
json.ai_generated message.ai_generated if local_assigns.fetch(:staff) { Current.user.staff? }
json.author do
  json.extract! message.author, :id, :name, :avatar_color
  json.staff message.author.staff?
end
