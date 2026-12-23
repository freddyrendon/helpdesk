require "rails_helper"

RSpec.describe "Saved views", type: :request do
  let(:organization) { create(:organization) }
  let(:lead) { create(:user, :lead, organization: organization) }
  let(:agent) { create(:user, :agent, organization: organization) }
  let(:other_agent) { create(:user, :agent, organization: organization) }
  let(:customer) { create(:user, organization: organization) }

  def view(**attributes)
    organization.saved_views.create!({ name: "View", user: agent }.merge(attributes))
  end

  it "lists shared views, then the user's own, by position, never another agent's" do
    view(name: "Mine second", position: 2)
    view(name: "Mine first", position: 1)
    view(name: "Shared", shared: true, position: 5)
    view(name: "Theirs", user: other_agent)
    create(:organization).saved_views.create!(name: "Elsewhere", shared: true)
    sign_in_as(agent)

    get "/api/v1/saved_views"

    expect(json["saved_views"].pluck("name")).to eq([ "Shared", "Mine first", "Mine second" ])
  end

  it "lets an agent create a personal view with ticket filters" do
    sign_in_as(agent)
    filters = { "status" => %w[open pending], "priority" => [ "urgent" ], "assignee_id" => "me", "sort" => "due_asc" }

    post "/api/v1/saved_views", params: { name: "Urgent", icon: "flame", position: 3, filters: filters }, as: :json

    expect(response).to have_http_status(:created)
    expect(json["saved_view"]).to include("name" => "Urgent", "icon" => "flame", "position" => 3,
                                          "shared" => false, "user_id" => agent.id, "filters" => filters)
  end

  it "accepts every ticket filter param" do
    sign_in_as(agent)
    filters = TicketFilter::PARAM_KEYS.index_with("1")

    post "/api/v1/saved_views", params: { name: "All", filters: filters }, as: :json

    expect(response).to have_http_status(:created)
    expect(json.dig("saved_view", "filters").keys).to match_array(
      %w[status priority assignee_id team_id category_id tag q sla requester_id created_from created_to sort]
    )
  end

  it "rejects unknown filter keys, nested values and non-objects" do
    sign_in_as(agent)

    [ { page: "2" }, { q: { nested: "x" } }, { status: [ { a: 1 } ] }, "open", [ "open" ], nil ].each do |filters|
      post "/api/v1/saved_views", params: { name: "Bad", filters: filters }, as: :json

      expect(response).to have_http_status(:unprocessable_content), "expected 422 for #{filters.inspect}"
    end
    expect(SavedView.count).to eq(0)
  end

  it "rejects a blank name and a missing position" do
    sign_in_as(agent)

    post "/api/v1/saved_views", params: { name: " ", position: nil, shared: nil }, as: :json

    expect(response).to have_http_status(:unprocessable_content)
    expect(json["errors"]).to include("Name can't be blank", "Position is not a number")
  end

  it "forbids an agent from creating a shared view; a lead may, and it has no owner" do
    sign_in_as(agent)
    post "/api/v1/saved_views", params: { name: "Team", shared: true }, as: :json
    expect(response).to have_http_status(:forbidden)

    reset!
    sign_in_as(lead)
    post "/api/v1/saved_views", params: { name: "Team", shared: true }, as: :json
    expect(response).to have_http_status(:created)
    expect(json["saved_view"]).to include("shared" => true, "user_id" => nil)
  end

  it "lets agents change only their own personal views" do
    mine = view
    theirs = view(user: other_agent)
    shared = view(shared: true)
    sign_in_as(agent)

    patch "/api/v1/saved_views/#{mine.id}", params: { name: "Renamed" }, as: :json
    expect(mine.reload.name).to eq("Renamed")

    patch "/api/v1/saved_views/#{mine.id}", params: { shared: true }, as: :json
    expect(response).to have_http_status(:forbidden)
    expect(mine.reload).to have_attributes(shared: false, user: agent)

    [ theirs, shared ].each do |record|
      patch "/api/v1/saved_views/#{record.id}", params: { name: "Taken" }, as: :json
      expect(response).to have_http_status(:forbidden)
      delete "/api/v1/saved_views/#{record.id}"
      expect(response).to have_http_status(:forbidden)
    end

    delete "/api/v1/saved_views/#{mine.id}"
    expect(response).to have_http_status(:no_content)
    expect(SavedView.ids).to contain_exactly(theirs.id, shared.id)
  end

  it "lets a lead change, unshare and delete shared views" do
    shared = view(shared: true)
    sign_in_as(lead)

    patch "/api/v1/saved_views/#{shared.id}", params: { filters: { sla: "breached" } }, as: :json
    expect(shared.reload.filters).to eq("sla" => "breached")

    patch "/api/v1/saved_views/#{shared.id}", params: { shared: false }, as: :json
    expect(shared.reload).to have_attributes(shared: false, user: lead)

    patch "/api/v1/saved_views/#{shared.id}", params: { shared: true }, as: :json
    delete "/api/v1/saved_views/#{shared.id}"
    expect(response).to have_http_status(:no_content)
  end

  it "returns 404 for another organization's view" do
    foreign = create(:organization).saved_views.create!(name: "Elsewhere", shared: true)
    sign_in_as(lead)

    patch "/api/v1/saved_views/#{foreign.id}", params: { name: "Mine" }, as: :json
    expect(response).to have_http_status(:not_found)

    delete "/api/v1/saved_views/#{foreign.id}"
    expect(response).to have_http_status(:not_found)
  end

  it "forbids customers" do
    shared = view(shared: true)
    sign_in_as(customer)

    get "/api/v1/saved_views"
    expect(response).to have_http_status(:forbidden)
    post "/api/v1/saved_views", params: { name: "x" }, as: :json
    expect(response).to have_http_status(:forbidden)
    patch "/api/v1/saved_views/#{shared.id}", params: { name: "x" }, as: :json
    expect(response).to have_http_status(:forbidden)
    delete "/api/v1/saved_views/#{shared.id}"
    expect(response).to have_http_status(:forbidden)
  end
end
