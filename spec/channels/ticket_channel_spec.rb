require "rails_helper"

RSpec.describe TicketChannel, type: :channel do
  let(:organization) { create(:organization) }
  let(:agent) { create(:user, :agent, organization: organization, name: "Dana Kim") }
  let(:customer) { create(:user, organization: organization) }
  let(:other_customer) { create(:user, organization: organization) }
  let(:ticket) { create(:ticket, organization: organization, requester: customer) }

  it "streams the staff variant to staff" do
    stub_connection current_user: agent
    subscribe(number: ticket.number)

    expect(subscription).to be_confirmed
    expect(subscription).to have_stream_from("ticket:#{ticket.id}:staff")
    expect(subscription).not_to have_stream_from("ticket:#{ticket.id}:public")
  end

  it "streams the public variant to the requester" do
    stub_connection current_user: customer
    subscribe(number: ticket.number)

    expect(subscription).to have_stream_from("ticket:#{ticket.id}:public")
    expect(subscription).not_to have_stream_from("ticket:#{ticket.id}:staff")
  end

  it "rejects a customer subscribing to another customer's ticket" do
    stub_connection current_user: other_customer
    subscribe(number: ticket.number)

    expect(subscription).to be_rejected
  end

  it "rejects tickets of other organizations" do
    stub_connection current_user: create(:user, :agent)
    subscribe(number: ticket.number)

    expect(subscription).to be_rejected
  end

  it "shares presence with the staff stream only" do
    stub_connection current_user: agent
    subscribe(number: ticket.number)

    expect { perform :presence, state: "typing" }
      .to have_broadcasted_to("ticket:#{ticket.id}:staff").with(
        type: "presence", user: { id: agent.id, name: "Dana Kim", avatar_color: agent.avatar_color }, state: "typing"
      ).and not_have_broadcasted_to("ticket:#{ticket.id}:public")
  end

  it "ignores unknown presence states" do
    stub_connection current_user: agent
    subscribe(number: ticket.number)

    expect { perform :presence, state: "dancing" }.not_to have_broadcasted_to("ticket:#{ticket.id}:staff")
  end

  it "announces leaving when the subscription ends" do
    stub_connection current_user: customer
    subscribe(number: ticket.number)

    expect { unsubscribe }.to have_broadcasted_to("ticket:#{ticket.id}:staff")
      .with(hash_including(type: "presence", state: "left"))
  end
end
