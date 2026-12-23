json.extract! message, :id, :body, :internal, :created_at
# Pass `staff:` when rendering outside a request (broadcasts).
json.ai_generated message.ai_generated if local_assigns.fetch(:staff) { Current.user.staff? }
json.author do
  json.extract! message.author, :id, :name, :avatar_color
  json.staff message.author.staff?
end
json.attachments message.attachments.sort_by(&:id) do |attachment|
  json.id attachment.id
  json.filename attachment.filename.to_s
  json.byte_size attachment.byte_size
  json.content_type attachment.content_type
  json.url api_v1_attachment_path(attachment)
end
