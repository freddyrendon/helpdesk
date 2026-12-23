# POST /passwords enqueues this for any address, so the request takes the same
# time whether or not there is an account. Who gets a link is decided here.
class PasswordResetJob < ApplicationJob
  queue_as :default

  # The arguments are whatever address a visitor typed.
  self.log_arguments = false

  # organization_slug: a portal's form names its organization; the staff sign-in
  # page sends none.
  def perform(email:, organization_slug:)
    user = User.find_by(email: email)
    return unless user&.may_sign_in?
    return if organization_slug.present? && user.organization.slug != organization_slug

    AccountMailer.with(user: user).password_reset.deliver_now
  end
end
