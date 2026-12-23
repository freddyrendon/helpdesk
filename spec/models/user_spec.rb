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

  describe "emails in a demo sandbox" do
    let(:sandbox) { create(:organization, sandbox: true, slug: "acme-0a1b2c") }

    it "carry the sandbox's suffix, so real addresses stay free" do
      user = create(:user, organization: sandbox, email: "Real.Person@Example.com")

      expect(user.email).to eq("real.person+sb0a1b2c@example.com")
      expect(create(:user, email: "real.person@example.com")).to be_persisted
    end

    it "keep the suffix when changed, without doubling it" do
      user = create(:user, organization: sandbox, email: "a@example.com")
      user.update!(email: "b@example.com")
      expect(user.reload.email).to eq("b+sb0a1b2c@example.com")

      user.update!(email: "c+sb0a1b2c@example.com")
      expect(user.reload.email).to eq("c+sb0a1b2c@example.com")
    end

    it "are left alone outside sandboxes" do
      expect(create(:user, email: "x@example.com").email).to eq("x@example.com")
    end
  end
end
