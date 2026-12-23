require "rails_helper"

RSpec.describe UserChannel, type: :channel do
  it "streams the user's own notifications" do
    user = create(:user)
    stub_connection current_user: user
    subscribe

    expect(subscription).to have_stream_from("user:#{user.id}")
  end
end
