require "swagger_helper"

RSpec.describe "Account access API", type: :request do
  let(:organization) { create(:organization) }
  let(:admin) { create(:user, :admin, organization: organization) }
  let(:invitee) { create(:user, :agent, organization: organization, invited_at: Time.current) }

  person = { type: :object,
             properties: { id: { type: :integer }, name: { type: :string }, email: { type: :string },
                           role: { type: :string, enum: User::ROLES }, active: { type: :boolean },
                           avatar_color: { type: :string, nullable: true }, title: { type: :string, nullable: true },
                           handle: { type: :string },
                           invitation_pending: { type: :boolean, description: "Sent to leads and admins only" } },
             required: %w[id name email role active avatar_color title handle] }
  user_schema = { type: :object, properties: { user: person }, required: %w[user] }
  new_password = { type: :object,
                   properties: { password: { type: :string, minLength: 8 }, password_confirmation: { type: :string } },
                   required: %w[password password_confirmation] }

  path "/api/v1/users" do
    post "Create a user, inviting them by email unless a password is given" do
      tags "Users"
      description "Admins only. Without a password the user is emailed a link to <APP_HOST>/accept-invite?token=, " \
                  "valid for 7 days. In a demo sandbox the stored email gains its +sb suffix."
      consumes "application/json"
      produces "application/json"
      parameter name: :body, in: :body, schema: {
        type: :object,
        properties: { name: { type: :string }, email: { type: :string }, role: { type: :string, enum: User::ROLES },
                      title: { type: :string }, password: { type: :string, minLength: 8 } },
        required: %w[name email]
      }
      let(:body) { { name: "Sam", email: "sam@example.com", role: "agent" } }
      before { sign_in_as(admin) }

      response "201", "user created" do
        schema user_schema
        run_test!
      end

      response "403", "not an admin" do
        let(:admin) { create(:user, :lead, organization: organization) }
        schema "$ref" => "#/components/schemas/error"
        run_test!
      end

      response "422", "invalid user" do
        let(:body) { { name: "", email: "sam@example.com" } }
        schema "$ref" => "#/components/schemas/errors"
        run_test!
      end
    end
  end

  path "/api/v1/users/{id}/resend_invite" do
    parameter name: :id, in: :path, schema: { type: :integer }

    post "Resend a pending invitation" do
      tags "Users"
      description "Admins only."
      produces "application/json"
      let(:id) { invitee.id }
      before { sign_in_as(admin) }

      response "200", "invitation sent" do
        schema user_schema
        run_test!
      end

      response "422", "the user has already set a password, or is deactivated" do
        let(:id) { create(:user, :agent, organization: organization).id }
        schema "$ref" => "#/components/schemas/errors"
        run_test!
      end

      response "403", "not an admin" do
        let(:admin) { create(:user, :lead, organization: organization) }
        schema "$ref" => "#/components/schemas/error"
        run_test!
      end

      response "404", "no such user in the organization" do
        let(:id) { 0 }
        schema "$ref" => "#/components/schemas/error"
        run_test!
      end
    end
  end

  token_property = { token: { type: :string } }
  token_body = { type: :object, properties: token_property, required: %w[token] }
  token_password = { type: :object, properties: token_property.merge(new_password[:properties]),
                     required: %w[token password password_confirmation] }

  path "/api/v1/invitations/lookup" do
    post "Look up an invitation" do
      tags "Account access"
      security []
      description "A POST so the token stays out of request logs. Rate limited per IP."
      consumes "application/json"
      produces "application/json"
      parameter name: :body, in: :body, schema: token_body
      let(:body) { { token: invitee.generate_token_for(:invitation) } }

      response "200", "the invitation" do
        schema type: :object,
               properties: { invitation: {
                 type: :object,
                 properties: { name: { type: :string }, email: { type: :string },
                               organization: { type: :object,
                                               properties: { name: { type: :string }, slug: { type: :string } },
                                               required: %w[name slug] } },
                 required: %w[name email organization]
               } },
               required: %w[invitation]
        run_test!
      end

      response "404", "invalid, expired, revoked or used token" do
        let(:body) { { token: "nonsense" } }
        schema "$ref" => "#/components/schemas/error"
        run_test!
      end
    end
  end

  path "/api/v1/invitations/accept" do
    post "Accept an invitation: set the password and sign in" do
      tags "Account access"
      security []
      description "Responds like POST /api/v1/session and sets the session cookie. Rate limited per IP."
      consumes "application/json"
      produces "application/json"
      parameter name: :body, in: :body, schema: token_password
      let(:token) { invitee.generate_token_for(:invitation) }
      let(:password) { "new-password-1" }
      let(:body) { { token: token, password: password, password_confirmation: password } }

      response "200", "signed in" do
        schema type: :object,
               properties: { user: person, organization: { type: :object }, abilities: { type: :object } },
               required: %w[user organization abilities]
        run_test!
      end

      response "404", "invalid, expired, revoked or used token" do
        let(:token) { "nonsense" }
        schema "$ref" => "#/components/schemas/error"
        run_test!
      end

      response "422", "password rejected" do
        let(:password) { "short" }
        schema "$ref" => "#/components/schemas/errors"
        run_test!
      end
    end
  end

  path "/api/v1/passwords" do
    post "Email a password reset link" do
      tags "Account access"
      security []
      description "Always 202, whether or not anyone was emailed. organization_slug limits it to that " \
                  "portal's users. The link is <APP_HOST>/reset-password?token=, valid for 30 minutes. " \
                  "5 requests a minute per IP."
      consumes "application/json"
      parameter name: :body, in: :body, schema: {
        type: :object, properties: { email: { type: :string }, organization_slug: { type: :string } },
        required: %w[email]
      }
      let(:body) { { email: "nobody@example.com" } }

      response "202", "accepted" do
        run_test!
      end
    end

    put "Set a new password with an emailed token" do
      tags "Account access"
      security []
      description "Signs the user out everywhere. Does not sign them in. Rate limited per IP."
      consumes "application/json"
      produces "application/json"
      parameter name: :body, in: :body, schema: token_password
      let(:token) { create(:user, organization: organization).password_reset_token }
      let(:password) { "new-password-1" }
      let(:body) { { token: token, password: password, password_confirmation: password } }

      response "204", "password changed" do
        run_test!
      end

      response "404", "invalid, expired or used token" do
        let(:token) { "nonsense" }
        schema "$ref" => "#/components/schemas/error"
        run_test!
      end

      response "422", "password rejected" do
        let(:password) { "short" }
        schema "$ref" => "#/components/schemas/errors"
        run_test!
      end
    end
  end
end
