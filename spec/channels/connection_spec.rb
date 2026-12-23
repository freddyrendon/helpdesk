require "rails_helper"

RSpec.describe ApplicationCable::Connection, type: :channel do
  let(:user) { create(:user, :agent) }

  it "identifies the user from the signed session cookie" do
    session = user.sessions.create!
    cookies.signed[:session_id] = session.id

    connect "/cable"

    expect(connection.current_user).to eq(user)
  end

  it "rejects connections without a session" do
    expect { connect "/cable" }.to have_rejected_connection
  end

  it "rejects sessions of deactivated users" do
    session = user.sessions.create!
    user.update_column(:active, false)
    cookies.signed[:session_id] = session.id

    expect { connect "/cable" }.to have_rejected_connection
  end

  it "rejects an unsigned session id" do
    cookies[:session_id] = user.sessions.create!.id

    expect { connect "/cable" }.to have_rejected_connection
  end
end
