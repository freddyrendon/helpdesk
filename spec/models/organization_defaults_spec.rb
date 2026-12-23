require "rails_helper"

RSpec.describe Organization, "#install_defaults!" do
  it "creates the default ticket categories once" do
    organization = create(:organization)

    2.times { organization.install_defaults! }

    expect(organization.categories.order(:position).pluck(:name)).to eq(%w[General Billing Technical])
    expect(organization.categories.pluck(:color)).to all(match(/\A#\h{6}\z/))
  end

  it "takes its tickets, messages and taxonomy with it when destroyed" do
    ticket = create(:ticket)
    organization = ticket.organization
    create(:ticket_message, ticket: ticket)
    create(:team, organization: organization)
    organization.install_defaults!

    organization.destroy!

    expect([ Ticket.count, TicketMessage.count, Team.count, Category.count, SlaPolicy.count, User.count ])
      .to eq([ 0, 0, 0, 0, 0, 0 ])
  end
end
