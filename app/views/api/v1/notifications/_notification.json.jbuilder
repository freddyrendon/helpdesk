json.extract! notification, :id, :kind, :data, :read_at, :created_at
json.ticket notification.ticket.slice(:number, :subject)
