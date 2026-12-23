require "rails_helper"

RSpec.describe "Notifications", type: :request do
  let(:organization) { create(:organization) }
  let(:agent) { create(:user, :agent, organization: organization) }
  let(:ticket) { create(:ticket, organization: organization) }

  def notify(user, kind: "assigned", read_at: nil, created_at: Time.current)
    Notification.create!(organization: organization, user: user, ticket: ticket, kind: kind,
                         read_at: read_at, created_at: created_at)
  end

  it "lists the user's own notifications, unread first then newest, with the unread count" do
    old_unread = notify(agent, created_at: 2.days.ago)
    new_read = notify(agent, read_at: 1.minute.ago)
    new_unread = notify(agent, kind: "replied", created_at: 1.hour.ago)
    notify(create(:user, :agent, organization: organization))
    sign_in_as(agent)

    get "/api/v1/notifications"

    expect(response).to have_http_status(:ok)
    expect(json["notifications"].pluck("id")).to eq([ new_unread.id, old_unread.id, new_read.id ])
    expect(json["notifications"].first).to include(
      "kind" => "replied", "read_at" => nil, "ticket" => { "number" => ticket.number, "subject" => ticket.subject }
    )
    expect(json["meta"]).to eq("unread_count" => 2)
  end

  it "returns at most 50" do
    51.times { notify(agent) }
    sign_in_as(agent)

    get "/api/v1/notifications"

    expect(json["notifications"].size).to eq(50)
    expect(json["meta"]["unread_count"]).to eq(51)
  end

  it "marks chosen notifications read, never another user's" do
    mine = notify(agent)
    other = notify(agent)
    theirs = notify(create(:user, :agent, organization: organization))
    sign_in_as(agent)

    post "/api/v1/notifications/read", params: { ids: [ mine.id, theirs.id ] }, as: :json

    expect(response).to have_http_status(:ok)
    expect(json).to eq("unread_count" => 1)
    expect([ mine, other, theirs ].map { |n| n.reload.read_at.present? }).to eq([ true, false, false ])
  end

  it "marks everything read" do
    2.times { notify(agent) }
    sign_in_as(agent)

    post "/api/v1/notifications/read", params: { all: true }, as: :json

    expect(json).to eq("unread_count" => 0)
    expect(agent.notifications.where(read_at: nil)).to be_empty
  end

  it "rejects a request naming nothing to mark" do
    sign_in_as(agent)

    post "/api/v1/notifications/read", params: {}, as: :json

    expect(response).to have_http_status(:unprocessable_content)
  end

  it "requires a session" do
    get "/api/v1/notifications"

    expect(response).to have_http_status(:unauthorized)
  end
end
