require "rails_helper"

RSpec.describe OrgChannel, type: :channel do
  let(:organization) { create(:organization) }

  it "streams the organization to staff" do
    stub_connection current_user: create(:user, :agent, organization: organization)
    subscribe

    expect(subscription).to have_stream_from("org:#{organization.id}")
  end

  it "rejects customers" do
    stub_connection current_user: create(:user, organization: organization)
    subscribe

    expect(subscription).to be_rejected
  end
end
