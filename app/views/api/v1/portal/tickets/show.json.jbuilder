json.ticket { json.partial! "api/v1/tickets/ticket_detail", ticket: @ticket }
json.messages @messages, partial: "api/v1/ticket_messages/message", as: :message
