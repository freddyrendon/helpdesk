require "rails_helper"

RSpec.describe OutboxDelivery do
  let(:organization) { create(:organization) }

  def message(**headers)
    Mail.new do
      to "casey@example.com"
      from "support@example.com"
      subject "Hello"
      text_part { body "Plain" }
      html_part do
        content_type "text/html; charset=UTF-8"
        body "<p>Rich</p>"
      end
    end.tap { |mail| headers.each { |name, value| mail[name] = value } }
  end

  it "stores the message for the organization instead of sending it" do
    mail = message("X-Helpdesk-Organization" => organization.id.to_s, "X-Helpdesk-Mailer" => "ticket_mailer#solved")

    described_class.new({}).deliver!(mail)

    expect(OutboundEmail.sole).to have_attributes(organization: organization, to: "casey@example.com",
                                                  subject: "Hello", text_body: "Plain", html_body: "<p>Rich</p>",
                                                  mailer_action: "ticket_mailer#solved")
  end

  it "refuses mail that names no organization" do
    expect { described_class.new({}).deliver!(message) }.to raise_error(ArgumentError, /organization/)
    expect(OutboundEmail.count).to eq(0)
  end

  it "is registered as the :outbox delivery method" do
    expect(ActionMailer::Base.delivery_methods[:outbox]).to eq(described_class)
  end
end
