require "rails_helper"

RSpec.describe TenantScoped do
  # No tenant-owned model references another yet, so use a throwaway table.
  before do
    ActiveRecord::Base.connection.create_table(:tenant_widgets, temporary: true) do |t|
      t.bigint :organization_id
      t.bigint :owner_id
    end
    stub_const("TenantWidget", Class.new(ApplicationRecord) do
      include TenantScoped
      belongs_to :owner, class_name: "User", optional: true
    end)
  end

  let(:organization) { create(:organization) }

  it "requires an organization" do
    widget = TenantWidget.new

    expect(widget).not_to be_valid
    expect(widget.errors[:organization]).to include("must exist")
  end

  it "accepts associated records from the same organization, or none" do
    owner = create(:user, organization: organization)

    expect(TenantWidget.new(organization: organization, owner: owner)).to be_valid
    expect(TenantWidget.new(organization: organization)).to be_valid
  end

  it "rejects associated records from another organization" do
    widget = TenantWidget.new(organization: organization, owner_id: create(:user).id)

    expect(widget).not_to be_valid
    expect(widget.errors[:owner]).to eq([ "must belong to the same organization" ])
  end

  it "adds no default scope" do
    expect(TenantWidget.all.where_values_hash).to eq({})
  end
end
