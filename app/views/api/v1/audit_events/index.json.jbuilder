json.events @events do |event|
  json.extract! event, :id, :action, :data, :created_at
  if event.actor
    json.actor { json.extract! event.actor, :id, :name }
  else
    json.actor nil
  end
  json.ticket { json.extract! event.ticket, :number, :subject }
end
json.meta do
  json.page @pagy.page
  json.pages @pagy.pages
  json.count @pagy.count
end
