# Setting a password through an emailed token (invitation, reset).
module PasswordParams
  extend ActiveSupport::Concern

  private
    # Sets the password once: the row is locked, and a request that lost the race
    # (the password, and so the token, changed meanwhile) finds nothing. Yields
    # inside the transaction; raises RecordInvalid for a bad password.
    def set_password(user)
      salt = user.password_salt
      user.with_lock do
        raise ActiveRecord::RecordNotFound unless user.password_salt == salt

        # has_secure_password ignores "" and only confirms a non-nil confirmation.
        if params[:password].to_s.empty?
          user.errors.add(:password, :blank)
          raise ActiveRecord::RecordInvalid, user
        end
        user.update!(password: params[:password].to_s, password_confirmation: params[:password_confirmation].to_s)
        yield if block_given?
      end
    end
end
