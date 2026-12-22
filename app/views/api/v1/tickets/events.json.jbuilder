json.events @events do |event|
  json.extract! event, :id, :action, :data, :created_at
  if event.actor
    json.actor { json.extract! event.actor, :id, :name, :avatar_color }
  else
    json.actor nil
  end
end
