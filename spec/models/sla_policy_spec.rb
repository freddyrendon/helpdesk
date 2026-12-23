require "rails_helper"

RSpec.describe SlaPolicy do
  let(:organization) { create(:organization) }

  it "installs the default business-minute targets once per organization" do
    # The factory adds the defaults too; start from none so this pins install_defaults!.
    organization.sla_policies.delete_all

    2.times { organization.install_defaults! }

    expect(organization.sla_policies.count).to eq(4)
    expect(organization.sla_policies.order(:id).pluck(:priority, :first_response_minutes, :resolution_minutes))
      .to contain_exactly([ "urgent", 60, 240 ], [ "high", 240, 1440 ], [ "normal", 480, 2880 ], [ "low", 1440, 5760 ])
  end

  it "requires positive whole minutes and one policy per priority" do
    organization.install_defaults!
    policy = organization.sla_policies.find_by!(priority: "high")

    expect(policy.update(first_response_minutes: 0)).to be(false)
    expect(policy.update(first_response_minutes: 1.5)).to be(false)
    expect(policy.update(resolution_minutes: nil)).to be(false)
    expect(organization.sla_policies.new(priority: "high", first_response_minutes: 1, resolution_minutes: 1)).not_to be_valid
    expect(organization.sla_policies.new(priority: "bogus", first_response_minutes: 1, resolution_minutes: 1)).not_to be_valid
  end

  it "leaves tickets without a policy when it is deleted" do
    organization.install_defaults!
    policy = organization.sla_policies.find_by!(priority: "normal")
    ticket = create(:ticket, organization: organization, sla_policy: policy)

    policy.delete

    expect(ticket.reload.sla_policy_id).to be_nil
  end
end
