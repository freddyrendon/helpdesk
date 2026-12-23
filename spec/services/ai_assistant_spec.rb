require "rails_helper"

RSpec.describe AiAssistant do
  let(:client) { FakeAnthropic.new }
  let(:assistant) { described_class.new(client: client) }
  let(:organization) { create(:organization) }
  let(:customer) { create(:user, organization: organization, name: "Casey Jones") }
  let(:agent) { create(:user, :agent, organization: organization) }
  let(:ticket) do
    create(:ticket, organization: organization, requester: customer,
                    subject: "Printer offline", description: "It will not print.")
  end

  def reply(body, author: customer, **attributes)
    create(:ticket_message, ticket: ticket, author: author, body: body, **attributes)
  end

  it "asks Sonnet with server-side fallbacks and returns only the text" do
    expect(assistant.summarize(ticket)).to eq("A reply from Claude")
    expect(client.requests.sole).to include(
      model: "claude-sonnet-5-6", max_tokens: 8000, fallbacks: :default,
      betas: [ "server-side-fallback-2026-07-01" ], output_config: { effort: :medium }
    )
  end

  it "sends the subject, description and thread, marking internal notes" do
    reply("Still broken")
    reply("Check the fuser", author: agent, internal: true)

    assistant.suggest_reply(ticket)

    expect(client.sent).to include(
      "subject" => "Printer offline", "description" => "It will not print.", "customer_first_name" => "Casey",
      "thread" => [
        { "from" => "customer", "internal_note" => false, "body" => "Still broken" },
        { "from" => "staff", "internal_note" => true, "body" => "Check the fuser" }
      ]
    )
    expect(client.requests.sole[:system_]).to include("to the customer", "never quote them")
  end

  it "keeps only the newest 30 messages" do
    31.times { |i| reply("message #{i}") }

    assistant.summarize(ticket)

    expect(client.sent["thread"].pluck("body")).to eq((1..30).map { |i| "message #{i}" })
  end

  it "keeps the thread within 12,000 characters, newest first" do
    reply("a" * 5_000)
    reply("b" * 8_000)
    reply("c" * 9_000)

    assistant.summarize(ticket)

    bodies = client.sent["thread"].pluck("body")
    expect(bodies.map { |body| body[0] }).to eq(%w[b c])
    expect(bodies.sum(&:length)).to eq(12_000)
  end

  [ :refusal, :max_tokens, :schema_enforcement_failed ].each do |stop_reason|
    it "raises rather than return output that stopped on #{stop_reason}" do
      client.stop_reason = stop_reason

      expect { assistant.summarize(ticket) }.to raise_error(AiAssistant::Error)
    end
  end

  it "raises on an empty answer" do
    client.reply = " "

    expect { assistant.suggest_reply(ticket) }.to raise_error(AiAssistant::Error)
  end

  it "turns SDK errors into its own" do
    client.reply = Anthropic::Errors::APIConnectionError.new(url: URI("https://api.anthropic.com"))

    expect { assistant.summarize(ticket) }.to raise_error(AiAssistant::Error)
  end

  describe "#triage" do
    let!(:billing) { create(:category, organization: organization, name: "Billing") }
    let(:fallback) { { category_id: nil, priority: "normal", confidence: 0.0 } }

    def triage
      assistant.triage(subject: "Charged twice", description: "Two charges.",
                       categories: organization.categories.to_a)
    end

    def answer(**fields)
      client.reply = fields.to_json
    end

    it "requests structured output and returns the validated result" do
      answer(category_id: billing.id, priority: "high", confidence: 0.9)

      expect(triage).to eq(category_id: billing.id, priority: "high", confidence: 0.9)
      expect(client.sent["categories"]).to include("id" => billing.id, "name" => "Billing")
      format = client.requests.sole.dig(:output_config, :format)
      expect(format).to include(type: :json_schema)
      expect(format[:schema]).to include(additionalProperties: false,
                                         required: %w[category_id priority confidence])
    end

    it "accepts no category and clamps the confidence" do
      answer(category_id: nil, priority: "low", confidence: 7)

      expect(triage).to eq(category_id: nil, priority: "low", confidence: 1.0)
    end

    it "drops a category from another organization" do
      answer(category_id: create(:category).id, priority: "high", confidence: 0.9)

      expect(triage).to eq(category_id: nil, priority: "high", confidence: 0.0)
    end

    it "replaces an unknown priority" do
      answer(category_id: billing.id, priority: "apocalyptic", confidence: 0.9)

      expect(triage).to eq(category_id: billing.id, priority: "normal", confidence: 0.0)
    end

    it "falls back on output that is not the expected JSON" do
      [ "not json", "[1]", "null", "{}" ].each do |text|
        client.reply = text

        expect(triage).to eq(fallback), text
      end
    end

    it "falls back when the answer was cut off or declined" do
      answer(category_id: billing.id, priority: "high", confidence: 0.9)
      client.stop_reason = :refusal

      expect(triage).to eq(fallback)
    end
  end
end
