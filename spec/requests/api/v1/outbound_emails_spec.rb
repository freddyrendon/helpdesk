require "rails_helper"

RSpec.describe "Outbound emails", type: :request do
  let(:organization) { create(:organization) }

  def email(subject, created_at: Time.current, org: organization)
    OutboundEmail.create!(organization: org, to: "casey@example.com", subject: subject, html_body: "<p>#{subject}</p>",
                          text_body: subject, mailer_action: "ticket_mailer#replied", created_at: created_at)
  end

  it "shows leads and admins the organization's outbox, newest first and paginated" do
    email("Older", created_at: 1.day.ago)
    email("Newer")
    email("Elsewhere", org: create(:organization))

    %i[lead admin].each do |role|
      reset!
      sign_in_as(create(:user, role, organization: organization))

      get "/api/v1/outbound_emails"

      expect(response).to have_http_status(:ok)
      expect(json["outbound_emails"].pluck("subject")).to eq(%w[Newer Older])
      expect(json["outbound_emails"].first).to include(
        "to" => "casey@example.com", "html_body" => "<p>Newer</p>", "text_body" => "Newer",
        "mailer_action" => "ticket_mailer#replied"
      )
      expect(json["meta"]).to eq("page" => 1, "pages" => 1, "count" => 2)
    end
  end

  it "pages through the outbox" do
    26.times { |n| email("Email #{n}", created_at: n.minutes.ago) }
    sign_in_as(create(:user, :admin, organization: organization))

    get "/api/v1/outbound_emails", params: { page: 2 }

    expect(json["outbound_emails"].pluck("subject")).to eq([ "Email 25" ])
    expect(json["meta"]).to include("page" => 2, "pages" => 2, "count" => 26)
  end

  it "shows invitation and reset links to admins only: a lead could take over an account with them" do
    email("Ticket")
    OutboundEmail.create!(organization: organization, to: "boss@example.com", subject: "Reset",
                          mailer_action: "account_mailer#password_reset")
    OutboundEmail.create!(organization: organization, to: "new@example.com", subject: "Invite",
                          mailer_action: "account_mailer#invitation")
    OutboundEmail.create!(organization: organization, to: "x@example.com", subject: "Untagged")
    # Only the exact account mailer actions are hidden.
    OutboundEmail.create!(organization: organization, to: "x@example.com", subject: "Other",
                          mailer_action: "account_mailer_digest#weekly")

    sign_in_as(create(:user, :lead, organization: organization))
    get "/api/v1/outbound_emails"
    expect(json["outbound_emails"].pluck("subject")).to contain_exactly("Ticket", "Untagged", "Other")

    reset!
    sign_in_as(create(:user, :admin, organization: organization))
    get "/api/v1/outbound_emails"
    expect(json["outbound_emails"].size).to eq(5)
  end

  it "is closed to agents and customers" do
    email("Secret")

    [ create(:user, :agent, organization: organization), create(:user, organization: organization) ].each do |user|
      reset!
      sign_in_as(user)

      get "/api/v1/outbound_emails"

      expect(response).to have_http_status(:forbidden)
    end
  end
end
