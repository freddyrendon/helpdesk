require "rails_helper"

RSpec.describe UserPolicy do
  let(:organization) { create(:organization) }
  let(:record) { create(:user, organization: organization) }

  def permitted(role)
    policy = described_class.new(create(:user, role: role, organization: organization), record)
    %i[index? show? create? update? deactivate?].select { |query| policy.public_send(query) }
  end

  it "gives admins everything, leads read access and others nothing" do
    expect(permitted("admin")).to eq(%i[index? show? create? update? deactivate?])
    expect(permitted("lead")).to eq(%i[index? show?])
    expect(permitted("agent")).to eq([])
    expect(permitted("customer")).to eq([])
  end

  it "denies an admin of another organization" do
    policy = described_class.new(create(:user, :admin), record)

    expect([ policy.show?, policy.update?, policy.deactivate? ]).to all(be(false))
  end
end
