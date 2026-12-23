# One ticket, by number, for whoever may see it (TicketPolicy#show?). Staff get
# `ticket:<id>:staff` (notes, events, presence); the requester gets
# `ticket:<id>:public` (customer fields and public messages only). See TicketActivity.
#
# Anyone subscribed may report presence; it goes to staff only:
# perform("presence", {state: "viewing" | "typing" | "left"}).
class TicketChannel < ApplicationCable::Channel
  PRESENCE_STATES = %w[viewing typing left].freeze

  def subscribed
    @ticket = current_user.organization.tickets.find_by(number: params[:number])
    return reject unless @ticket && TicketPolicy.new(current_user, @ticket).show?

    stream_from "ticket:#{@ticket.id}:#{current_user.staff? ? 'staff' : 'public'}"
  end

  def unsubscribed
    broadcast_presence("left") if @ticket
  end

  def presence(data)
    broadcast_presence(data["state"]) if PRESENCE_STATES.include?(data["state"])
  end

  private
    def broadcast_presence(state)
      ActionCable.server.broadcast("ticket:#{@ticket.id}:staff", {
        type: "presence", user: current_user.slice(:id, :name, :avatar_color), state: state
      })
    end
end
