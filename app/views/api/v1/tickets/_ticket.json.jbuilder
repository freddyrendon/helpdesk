# Customers get their own tickets without internal fields (team, tags, SLA).
# Pass `staff:` when rendering outside a request (broadcasts).
staff = local_assigns.fetch(:staff) { Current.user.staff? }
json.extract! ticket, :number, :subject, :status, :priority, :channel
json.category ticket.category ? ticket.category.slice(:id, :name, :color) : nil
json.requester { json.partial! "api/v1/tickets/person", person: ticket.requester, email: true }
if ticket.assignee
  json.assignee { json.partial! "api/v1/tickets/person", person: ticket.assignee, email: staff }
else
  json.assignee nil
end
if staff
  json.team ticket.team ? ticket.team.slice(:id, :name) : nil
  json.tags ticket.tags.map(&:name).sort
  json.sla do
    json.extract! ticket, :first_response_due_at, :resolution_due_at
    json.state ticket.sla_state
  end
  json.first_responded_at ticket.first_responded_at
end
json.extract! ticket, :created_at, :updated_at, :last_activity_at, :csat_score
json.message_count staff ? ticket.messages_count : ticket.public_messages_count
