require "rails_helper"

RSpec.describe "Passwords", type: :request do
  let(:organization) { create(:organization, name: "Acme") }
  let!(:user) { create(:user, :agent, organization: organization, email: "dana@example.com") }

  before { ActionMailer::Base.deliveries.clear }

  def request_reset(params = { email: "dana@example.com" })
    perform_enqueued_jobs { post "/api/v1/passwords", params: params, as: :json }
  end

  def mailed_token
    ActionMailer::Base.deliveries.last.text_part.decoded[%r{http://example\.com/reset-password\?token=(\S+)}, 1]
  end

  def reset_password(token, password: "new-password-1", confirmation: password)
    put "/api/v1/passwords",
        params: { token: token, password: password, password_confirmation: confirmation }, as: :json
  end

  def expect_accepted_silently
    expect(response).to have_http_status(:accepted)
    expect(response.body).to be_empty
  end

  describe "POST /api/v1/passwords" do
    it "emails staff a reset link" do
      request_reset(email: " DANA@example.com ")

      expect_accepted_silently
      mail = ActionMailer::Base.deliveries.sole
      expect(mail.to).to eq([ "dana@example.com" ])
      expect(mail.subject).to eq("Reset your Acme password")
      expect(mail.html_part.decoded).to include("http://example.com/reset-password?token=#{mailed_token}")
      expect(User.find_by_password_reset_token(mailed_token)).to eq(user)
    end

    it "emails customers too, scoped to the portal's organization" do
      customer = create(:user, organization: organization)

      request_reset(email: customer.email, organization_slug: organization.slug)

      expect(ActionMailer::Base.deliveries.sole.to).to eq([ customer.email ])
    end

    it "mails a token that can sit in a URL path, whatever the address" do
      # Plain base64 would encode these with "/", "+" and padding.
      odd = create(:user, organization: organization, email: "a???~~~???~~~@example.com")
      odd.update!(invited_at: Time.current)

      [ odd.password_reset_token, odd.generate_token_for(:invitation) ].each do |token|
        expect(token).to match(/\A[A-Za-z0-9_-]+\z/)
      end
    end

    it "does the same work in the request whether or not the account exists" do
      [ user.email, "nobody@example.com" ].each do |email|
        queries = []
        subscriber = ->(*, payload) { queries << payload[:sql] if payload[:sql].include?('"users"') }

        expect do
          ActiveSupport::Notifications.subscribed(subscriber, "sql.active_record") do
            post "/api/v1/passwords", params: { email: email }, as: :json
          end
        end.to have_enqueued_job(PasswordResetJob).with(email: email, organization_slug: "").exactly(:once)
        expect(queries).to be_empty
      end
    end

    it "keeps addresses out of the job log" do
      expect(PasswordResetJob.log_arguments).to be(false)
    end

    it "answers the same, sending nothing, for anyone who cannot reset" do
      inactive = create(:user, :inactive, organization: organization)
      template_user = create(:user, organization: create(:organization, template: true))
      elsewhere = create(:organization)

      [ { email: "nobody@example.com" }, { email: inactive.email }, { email: template_user.email },
        { email: user.email, organization_slug: elsewhere.slug },
        { email: user.email, organization_slug: "no-such-org" }, {} ].each do |params|
        request_reset(params)

        expect_accepted_silently
      end
      expect(ActionMailer::Base.deliveries).to be_empty
    end

    it "is rate limited" do
      allow(Api::V1::PasswordsController.cache_store).to receive(:increment).and_return(6)

      request_reset

      expect(response).to have_http_status(:too_many_requests)
      expect(json).to eq("error" => "rate_limited")
    end
  end

  describe "PUT /api/v1/passwords/:token" do
    let!(:token) do
      request_reset
      mailed_token
    end

    def expect_not_found
      expect(response).to have_http_status(:not_found)
      expect(json).to eq("error" => "not_found")
    end

    it "sets the password, ends every session and closes their sockets" do
      sign_in_as(user)
      user.sessions.create!
      reset!

      expect { reset_password(token) }.to have_broadcasted_to("action_cable/#{user.to_gid_param}")

      expect(response).to have_http_status(:no_content)
      expect(user.sessions.count).to eq(0)
      expect(user.reload.authenticate("new-password-1")).to be_truthy
    end

    it "accepts a pending invitation" do
      user.update_columns(invited_at: Time.current)

      reset_password(token)

      expect(user.reload.invitation_accepted_at).to be_present
    end

    it "loses to a password set between the lookup and the lock" do
      user.sessions.create!
      allow_any_instance_of(User).to receive(:with_lock).and_wrap_original do |original, *args, &block|
        User.find(original.receiver.id).update!(password: "winner-password-1")
        original.call(*args, &block)
      end

      reset_password(token)

      expect_not_found
      expect(user.reload.authenticate("winner-password-1")).to be_truthy
      expect(user.sessions.count).to eq(1)
    end

    it "works only once" do
      reset_password(token)
      reset_password(token, password: "another-password")

      expect_not_found
      expect(user.reload.authenticate("new-password-1")).to be_truthy
    end

    it "expires after 30 minutes" do
      travel 31.minutes

      reset_password(token)

      expect_not_found
    end

    it "returns 404 for an invalid token" do
      reset_password("nonsense")

      expect_not_found
    end

    it "refuses a user deactivated since" do
      user.update!(active: false)

      reset_password(token)

      expect_not_found
    end

    it "returns 422 for bad passwords, keeping sessions" do
      user.sessions.create!

      [ [ "short", "short" ], [ "new-password-1", "different-1" ], [ "", "" ] ].each do |password, confirmation|
        reset_password(token, password: password, confirmation: confirmation)

        expect(response).to have_http_status(:unprocessable_content)
        expect(json["errors"]).to be_present
      end
      expect(user.sessions.count).to eq(1)
    end

    it "is rate limited" do
      allow(Api::V1::PasswordsController.cache_store).to receive(:increment).and_return(11)

      reset_password(token)

      expect(response).to have_http_status(:too_many_requests)
    end
  end
end
