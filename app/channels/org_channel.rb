# Staff only: every ticket created or changed in the organization
# ({type: "ticket.created" | "ticket.updated", ticket}; see TicketActivity).
class OrgChannel < ApplicationCable::Channel
  def subscribed
    return reject unless current_user.staff?

    stream_from "org:#{current_user.organization_id}"
  end
end
