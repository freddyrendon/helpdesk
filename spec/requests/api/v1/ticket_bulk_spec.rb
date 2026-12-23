require "rails_helper"

RSpec.describe "Ticket bulk updates", type: :request do
  let(:organization) { create(:organization) }
  let!(:agent) { create(:user, :agent, organization: organization) }
  let!(:teammate) { create(:user, :agent, organization: organization) }
  let(:customer) { create(:user, organization: organization) }
  let!(:unassigned) { create(:ticket, organization: organization, requester: customer) }
  let!(:mine) { create(:ticket, organization: organization, requester: customer, assignee: agent) }
  let!(:theirs) { create(:ticket, organization: organization, requester: customer, assignee: teammate) }
  let(:numbers) { [ unassigned, mine, theirs ].map(&:number) }

  it "reports a ticket assigned to someone else as forbidden for an agent" do
    sign_in_as(agent)

    post "/api/v1/tickets/bulk", params: { numbers: numbers, changes: { assignee_id: agent.id } }, as: :json

    expect(response).to have_http_status(:ok)
    expect(json).to eq("updated" => 2, "failed" => [ { "number" => theirs.number, "error" => "forbidden" } ])
    expect([ unassigned, mine, theirs ].map { |t| t.reload.assignee_id }).to eq([ agent.id, agent.id, teammate.id ])
  end

  it "lets a lead update them all" do
    sign_in_as(create(:user, :lead, organization: organization))

    post "/api/v1/tickets/bulk", params: { numbers: numbers, changes: { assignee_id: agent.id, status: "pending",
                                                                       add_tags: [ "Q4" ] } }, as: :json

    expect(json).to eq("updated" => 3, "failed" => [])
    expect(organization.tickets.pluck(:assignee_id, :status).uniq).to eq([ [ agent.id, "pending" ] ])
    expect(organization.tickets.map { |t| t.tags.pluck(:name) }.uniq).to eq([ [ "q4" ] ])
  end

  it "reports unknown numbers (including other organizations') and invalid changes per ticket" do
    foreign = create(:ticket, number: 4242)
    sign_in_as(create(:user, :admin, organization: organization))

    post "/api/v1/tickets/bulk", params: { numbers: [ mine.number, foreign.number ], changes: { status: "bogus" } },
                                 as: :json

    expect(json["updated"]).to eq(0)
    expect(json["failed"]).to contain_exactly(
      { "number" => mine.number, "error" => "Status is not included in the list" },
      { "number" => 4242, "error" => "not_found" }
    )
    expect(foreign.reload.status).to eq("new")
  end

  it "returns 404 for an assignee from another organization" do
    sign_in_as(create(:user, :lead, organization: organization))

    post "/api/v1/tickets/bulk", params: { numbers: numbers, changes: { assignee_id: create(:user, :agent).id } },
                                 as: :json

    expect(response).to have_http_status(:not_found)
  end

  it "forbids customers" do
    sign_in_as(customer)

    post "/api/v1/tickets/bulk", params: { numbers: numbers, changes: { status: "closed" } }, as: :json

    expect(response).to have_http_status(:forbidden)
  end

  it "rejects more than 100 numbers" do
    sign_in_as(agent)

    post "/api/v1/tickets/bulk", params: { numbers: (1..101).to_a, changes: { status: "open" } }, as: :json

    expect(response).to have_http_status(:unprocessable_content)
    expect(json["errors"]).to eq([ "Select between 1 and 100 tickets" ])
  end
end
