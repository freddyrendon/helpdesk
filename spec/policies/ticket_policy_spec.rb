require "rails_helper"

RSpec.describe TicketPolicy do
  let(:organization) { create(:organization) }
  let(:customer) { create(:user, organization: organization) }
  let(:agent) { create(:user, :agent, organization: organization) }
  let(:teammate) { create(:user, :agent, organization: organization) }
  let(:lead) { create(:user, :lead, organization: organization) }
  let(:ticket) { create(:ticket, organization: organization, requester: customer) }

  def policy(user, record = ticket) = described_class.new(user, record)

  it "lets customers see only their own tickets" do
    expect(policy(customer).show?).to be(true)
    expect(policy(create(:user, organization: organization)).show?).to be(false)
    expect(described_class::Scope.new(customer, Ticket).resolve).to eq([ ticket ])
  end

  it "keeps events and updates from customers" do
    expect(policy(customer).events?).to be(false)
    expect(policy(customer).update?).to be(false)
  end

  it "lets agents update their own and unassigned tickets only" do
    expect(policy(agent).update?).to be(true)
    ticket.assignee = teammate
    expect(policy(agent).update?).to be(false)
    expect(policy(lead).update?).to be(true)
  end

  it "lets agents assign only to themselves or nobody" do
    expect(policy(agent).assign_to?(agent.id)).to be(true)
    expect(policy(agent).assign_to?(nil)).to be(true)
    expect(policy(agent).assign_to?(teammate.id)).to be(false)
    expect(policy(lead).assign_to?(teammate.id)).to be(true)
  end

  it "denies staff of other organizations" do
    expect(policy(create(:user, :admin)).show?).to be(false)
    expect(described_class::Scope.new(create(:user, :admin), Ticket).resolve).to be_empty
  end
end
