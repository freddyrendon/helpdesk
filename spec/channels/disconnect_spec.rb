require "rails_helper"

# Sockets are authorized once, at connect and subscribe; changes that revoke
# access must close them so they authorize again.
RSpec.describe "Cable disconnects", type: :request do
  let(:organization) { create(:organization) }
  let!(:admin) { create(:user, :admin, organization: organization) }
  let(:agent) { create(:user, :agent, organization: organization) }

  def disconnect_stream(user)
    "action_cable/#{user.to_gid_param}"
  end

  it "disconnects a deactivated user" do
    expect { agent.update!(active: false) }
      .to have_broadcasted_to(disconnect_stream(agent)).with(type: "disconnect", reconnect: true)
  end

  it "disconnects a user whose role changes" do
    expect { agent.update!(role: "customer") }.to have_broadcasted_to(disconnect_stream(agent)).exactly(:once)
  end

  it "leaves other changes alone" do
    expect { agent.update!(name: "Renamed") }.not_to have_broadcasted_to(disconnect_stream(agent))
  end

  it "does not disconnect when the change rolls back" do
    expect {
      User.transaction do
        agent.update!(active: false)
        raise ActiveRecord::Rollback
      end
    }.not_to have_broadcasted_to(disconnect_stream(agent))
  end

  it "disconnects on logout" do
    sign_in_as(agent)

    expect { delete "/api/v1/session" }.to have_broadcasted_to(disconnect_stream(agent)).exactly(:once)
    expect(response).to have_http_status(:no_content)
  end

  it "disconnects when an admin deactivates or demotes someone through the API" do
    sign_in_as(admin)

    expect { patch "/api/v1/users/#{agent.id}", params: { role: "customer" }, as: :json }
      .to have_broadcasted_to(disconnect_stream(agent))
    expect { patch "/api/v1/users/#{agent.id}/deactivate" }.to have_broadcasted_to(disconnect_stream(agent))
  end
end
