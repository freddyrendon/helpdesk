json.outbound_emails @outbound_emails do |email|
  json.extract! email, :id, :to, :subject, :html_body, :text_body, :mailer_action, :created_at
end
json.meta do
  json.page @pagy.page
  json.pages @pagy.pages
  json.count @pagy.count
end
