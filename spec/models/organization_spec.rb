require "rails_helper"

RSpec.describe Organization do
  it "has the documented defaults" do
    organization = create(:organization).reload

    expect(organization).to have_attributes(time_zone: "America/Chicago", sandbox: false, template: false,
                                            ticket_sequence: 1000)
    expect(organization.business_hours).to eq(%w[mon tue wed thu fri].index_with { [ "09:00", "17:00" ] })
  end

  it "builds a unique slug from the name" do
    slugs = Array.new(3) { create(:organization, name: "Acme Corp").slug }

    expect(slugs).to eq(%w[acme-corp acme-corp-2 acme-corp-3])
  end

  it "falls back to a generic slug for a name with no latin characters" do
    expect(create(:organization, name: "株式会社").slug).to eq("workspace")
  end

  it "takes its users and their sessions with it when destroyed" do
    user = create(:user)
    user.sessions.create!

    user.organization.destroy!

    expect([ User.count, Session.count ]).to eq([ 0, 0 ])
  end
end
