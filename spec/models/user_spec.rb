require "rails_helper"

RSpec.describe User do
  it "knows staff from customers" do
    staff = described_class.roles.keys.select { |role| build(:user, role: role).staff? }
    seniors = described_class.roles.keys.select { |role| build(:user, role: role).lead_or_admin? }

    expect(described_class.roles.keys).to eq(%w[customer agent lead admin])
    expect(staff).to eq(%w[agent lead admin])
    expect(seniors).to eq(%w[lead admin])
  end

  it "has a globally unique, case-insensitive email enforced by the database" do
    create(:user, email: "sam@example.com")
    duplicate = build(:user, email: "other@example.com")
    duplicate.save!

    expect { duplicate.update_column(:email, "SAM@example.com") }.to raise_error(ActiveRecord::RecordNotUnique)
  end

  it "gets an avatar colour" do
    expect(create(:user).avatar_color).to match(/\A#\h{6}\z/)
  end
end
