json.notifications @notifications, partial: "api/v1/notifications/notification", as: :notification
json.meta { json.unread_count @unread_count }
