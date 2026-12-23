# Sign-in links. Every action takes a `user:` param. The tokens are made here,
# at delivery, so they are never stored in the job queue. The links let their
# holder set the password: the outbox shows these emails to admins only.
class AccountMailer < ApplicationMailer
  before_action do
    @user = params.fetch(:user)
    @organization = @user.organization
  end

  def invitation
    @url = app_url("/accept-invite", token: @user.generate_token_for(:invitation))
    send_mail "You're invited to #{@organization.name} on Helpdesk"
  end

  def password_reset
    @url = app_url("/reset-password", token: @user.password_reset_token)
    send_mail "Reset your #{@organization.name} password"
  end

  private
    def send_mail(subject)
      mail to: email_address_with_name(@user.email, @user.name), subject: subject,
           from: email_address_with_name(self.class.default[:from], @organization.name)
    end
end
