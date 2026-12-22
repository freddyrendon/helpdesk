staff = local_assigns.fetch(:staff) { Current.user.staff? }
json.partial! "api/v1/tickets/ticket", ticket: ticket, staff: staff
json.extract! ticket, :description, :csat_comment
json.extract! ticket, :first_responded_at, :solved_at, :closed_at if staff
