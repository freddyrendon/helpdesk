require "rails_helper"

RSpec.describe "Invitations", type: :request do
  let(:organization) { create(:organization, name: "Acme & Co") }
  let!(:admin) { create(:user, :admin, organization: organization) }
  let(:invite_params) { { name: "Sam Lee", email: "sam@example.com", role: "agent" } }

  before { ActionMailer::Base.deliveries.clear }

  def invite(params = invite_params)
    sign_in_as(admin)
    perform_enqueued_jobs { post "/api/v1/users", params: params, as: :json }
    expect(response).to have_http_status(:created)
    User.find(json.dig("user", "id"))
  end

  # The token in the link of the newest email.
  def mailed_token
    ActionMailer::Base.deliveries.last.text_part.decoded[%r{http://example\.com/accept-invite\?token=(\S+)}, 1]
  end

  def lookup(token)
    post "/api/v1/invitations/lookup", params: { token: token }, as: :json
  end

  def accept(token, password: "new-password-1", confirmation: password)
    post "/api/v1/invitations/accept",
         params: { token: token, password: password, password_confirmation: confirmation }, as: :json
  end

  def expect_not_found
    expect(response).to have_http_status(:not_found)
    expect(json).to eq("error" => "not_found")
  end

  describe "POST /api/v1/users" do
    it "invites a user created without a password" do
      user = invite

      expect(user).to have_attributes(organization: organization, role: "agent", invitation_accepted_at: nil)
      expect(user.invited_at).to be_present
      expect(json["user"].keys).to contain_exactly("id", "name", "email", "role", "active", "avatar_color",
                                                   "title", "handle", "invitation_pending")
      expect(json.dig("user", "invitation_pending")).to be(true)
      expect(ActionMailer::Base.deliveries.size).to eq(1)
      mail = ActionMailer::Base.deliveries.last
      expect(mail.to).to eq([ "sam@example.com" ])
      expect(mail.subject).to eq("You're invited to Acme & Co on Helpdesk")
      expect(mail.html_part.decoded).to include("http://example.com/accept-invite?token=#{mailed_token}")
      expect(User.find_by_token_for(:invitation, mailed_token)).to eq(user)
    end

    it "treats a blank password as none" do
      invite(invite_params.merge(password: ""))

      expect(mailed_token).to be_present
    end

    it "still accepts an explicit password, without inviting" do
      user = invite(invite_params.merge(password: "password123"))

      expect(user.invited_at).to be_nil
      expect(json.dig("user", "invitation_pending")).to be(false)
      expect(ActionMailer::Base.deliveries).to be_empty
      expect(user.authenticate("password123")).to be_truthy
    end

    it "enqueues the email rather than sending it in the request" do
      sign_in_as(admin)

      expect { post "/api/v1/users", params: invite_params, as: :json }
        .to have_enqueued_mail(AccountMailer, :invitation)
    end

    it "invites nobody when the user is invalid" do
      sign_in_as(admin)

      expect { post "/api/v1/users", params: invite_params.merge(email: admin.email), as: :json }
        .not_to have_enqueued_mail
      expect(response).to have_http_status(:unprocessable_content)
    end

    it "is forbidden to non-admins" do
      sign_in_as(create(:user, :lead, organization: organization))

      expect { post "/api/v1/users", params: invite_params, as: :json }.not_to have_enqueued_mail
      expect(response).to have_http_status(:forbidden)
    end

    it "keeps the sandbox suffix, and emails the suffixed address" do
      organization.update!(sandbox: true, slug: "acme-abc123")

      user = invite

      expect(user.email).to eq("sam+sbabc123@example.com")
      expect(json.dig("user", "email")).to eq("sam+sbabc123@example.com")
      expect(ActionMailer::Base.deliveries.last.to).to eq([ "sam+sbabc123@example.com" ])
    end

    it "files the email in the outbox" do
      previous = AccountMailer.delivery_method
      AccountMailer.delivery_method = :outbox

      invite

      email = organization.outbound_emails.sole
      expect(email).to have_attributes(to: "sam@example.com", mailer_action: "account_mailer#invitation")
      expect(email.text_body).to include("http://example.com/accept-invite?token=")
    ensure
      AccountMailer.delivery_method = previous
    end
  end

  describe "POST /api/v1/users/:id/resend_invite" do
    let!(:user) { invite.tap { ActionMailer::Base.deliveries.clear } }

    def resend(target = user)
      perform_enqueued_jobs { post "/api/v1/users/#{target.id}/resend_invite" }
    end

    it "sends another invitation while the password is not set" do
      resend

      expect(response).to have_http_status(:ok)
      expect(json.dig("user", "id")).to eq(user.id)
      expect(User.find_by_token_for(:invitation, mailed_token)).to eq(user)
    end

    it "revokes the earlier link" do
      original = User.find(user.id).generate_token_for(:invitation)
      travel 1.minute

      resend
      latest = mailed_token
      reset!

      lookup(original)
      expect_not_found
      accept(original)
      expect_not_found
      lookup(latest)
      expect(response).to have_http_status(:ok)
      expect(user.reload.invited_at).to be_within(1.second).of(Time.current)
    end

    it "returns 422 once accepted" do
      user.update!(password: "new-password-1")

      resend

      expect(response).to have_http_status(:unprocessable_content)
      expect(json).to eq("errors" => [ "User has already set a password" ])
      expect(ActionMailer::Base.deliveries).to be_empty
    end

    it "returns 422 for a user who was never invited" do
      resend(create(:user, :agent, organization: organization))

      expect(response).to have_http_status(:unprocessable_content)
    end

    it "returns 422 for a deactivated user" do
      user.update!(active: false)

      resend

      expect(response).to have_http_status(:unprocessable_content)
      expect(json).to eq("errors" => [ "User is deactivated" ])
    end

    it "is forbidden to non-admins" do
      sign_in_as(create(:user, :lead, organization: organization))

      resend

      expect(response).to have_http_status(:forbidden)
      expect(ActionMailer::Base.deliveries).to be_empty
    end

    it "returns 404 for another organization's user" do
      resend(create(:user))

      expect_not_found
    end
  end

  describe "accepting" do
    let!(:user) { invite }
    let!(:token) { mailed_token }

    before { reset! }

    it "describes the invitation without a session" do
      lookup(token)

      expect(response).to have_http_status(:ok)
      expect(json).to eq("invitation" => {
        "name" => "Sam Lee", "email" => "sam@example.com",
        "organization" => { "name" => "Acme & Co", "slug" => organization.slug }
      })
    end

    it "sets the password, marks it accepted and signs in" do
      accept(token)

      expect(response).to have_http_status(:ok)
      accepted = json
      expect(accepted.keys).to contain_exactly("user", "organization", "abilities")
      expect(user.reload.invitation_accepted_at).to be_present
      expect(user.sessions.count).to eq(1)
      get "/api/v1/me"
      expect(json).to eq(accepted)
      reset!
      sign_in_as(user, password: "new-password-1")
    end

    it "ends the session of whoever was signed in on this browser" do
      other = create(:user, :agent, organization: organization)
      sign_in_as(other)

      accept(token)

      expect(response).to have_http_status(:ok)
      expect(other.sessions.count).to eq(0)
      get "/api/v1/me"
      expect(json.dig("user", "id")).to eq(user.id)
    end

    it "loses to a password set between the lookup and the lock" do
      allow_any_instance_of(User).to receive(:with_lock).and_wrap_original do |original, *args, &block|
        User.find(original.receiver.id).update!(password: "winner-password-1")
        original.call(*args, &block)
      end

      accept(token)

      expect_not_found
      expect(user.reload.authenticate("winner-password-1")).to be_truthy
      expect(user.sessions).to be_empty
    end

    it "does not take a password reset token" do
      reset_token = user.password_reset_token

      lookup(reset_token)
      expect_not_found
      accept(reset_token)
      expect_not_found
    end

    it "is not a password reset token" do
      put "/api/v1/passwords",
          params: { token: token, password: "new-password-1", password_confirmation: "new-password-1" }, as: :json

      expect_not_found
      expect(user.reload.invitation_accepted_at).to be_nil
    end

    it "keeps the token out of the URL and filters it from logged parameters" do
      lookup(token)

      expect(request.filtered_path).to eq("/api/v1/invitations/lookup")
      expect(request.filtered_parameters["token"]).to eq("[FILTERED]")
    end

    it "returns 404 for a missing or malformed token" do
      [ nil, [ token ], { "a" => "b" } ].each do |bad|
        lookup(bad)
        expect_not_found
      end
    end

    it "works only once" do
      accept(token)
      reset!

      accept(token, password: "another-password")
      expect_not_found
      lookup(token)
      expect_not_found
      expect(user.reload.authenticate("new-password-1")).to be_truthy
    end

    it "returns 422 for bad passwords and stays usable" do
      { [ "short", "short" ] => "Password is too short (minimum is 8 characters)",
        [ "new-password-1", "different-1" ] => "Password confirmation doesn't match Password",
        [ "new-password-1", nil ] => "Password confirmation doesn't match Password",
        [ "", "" ] => "Password can't be blank",
        [ nil, nil ] => "Password can't be blank" }.each do |(password, confirmation), message|
        accept(token, password: password, confirmation: confirmation)

        expect(response).to have_http_status(:unprocessable_content)
        expect(json["errors"]).to include(message)
      end
      expect(user.reload.invitation_accepted_at).to be_nil
      expect(Session.where(user: user)).to be_empty

      accept(token)
      expect(response).to have_http_status(:ok)
    end

    it "expires after 7 days" do
      travel 7.days - 1.minute
      lookup(token)
      expect(response).to have_http_status(:ok)

      travel 2.minutes
      lookup(token)
      expect_not_found
      accept(token)
      expect_not_found
    end

    it "returns 404 for an invalid token" do
      lookup("nonsense")
      expect_not_found
      accept("nonsense")
      expect_not_found
    end

    it "dies with a change of address" do
      user.update!(email: "right@example.com")

      accept(token)

      expect_not_found
    end

    it "refuses a deactivated user" do
      user.update!(active: false)

      lookup(token)
      expect_not_found
      accept(token)
      expect_not_found
    end

    it "never lets a template user accept" do
      organization.update!(template: true)

      lookup(token)
      expect_not_found
      accept(token)
      expect_not_found
      expect(Session.where(user: user)).to be_empty
    end

    it "is rate limited" do
      allow(Api::V1::InvitationsController.cache_store).to receive(:increment).and_return(11)

      lookup(token)
      expect(response).to have_http_status(:too_many_requests)
      accept(token)
      expect(response).to have_http_status(:too_many_requests)
      expect(json).to eq("error" => "rate_limited")
    end
  end
end
