json.tickets @tickets, partial: "api/v1/tickets/ticket", as: :ticket
json.meta do
  json.page @pagy.page
  json.pages @pagy.pages
  json.count @pagy.count
end
