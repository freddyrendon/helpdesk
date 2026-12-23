# The user's own notifications as they arrive ({type: "notification.created", notification}).
class UserChannel < ApplicationCable::Channel
  def subscribed
    stream_from "user:#{current_user.id}"
  end
end
