module ApplicationCable
  # Identifies the user from the same signed session cookie the API uses.
  class Connection < ActionCable::Connection::Base
    identified_by :current_user

    def connect
      self.current_user = find_verified_user || reject_unauthorized_connection
    end

    private
      def find_verified_user
        id = cookies.signed[:session_id]
        Session.joins(:user).merge(User.where(active: true)).find_by(id: id)&.user if id
      end
  end
end
