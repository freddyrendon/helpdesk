require "rails_helper"

RSpec.describe AutomationRule do
  let(:organization) { create(:organization) }

  def rule(**attributes)
    build(:automation_rule, organization: organization, **attributes)
  end

  def condition(field, operator, value)
    rule(conditions: [ { field: field, operator: operator, value: value } ])
  end

  def action(type, value)
    rule(actions: [ { type: type, value: value } ])
  end

  it "accepts every well-formed condition and action" do
    category = create(:category, organization: organization)
    team = create(:team, organization: organization)
    agent = create(:user, :agent, organization: organization)

    record = rule(
      conditions: [
        { field: "category_id", operator: "eq", value: category.id },
        { field: "category_id", operator: "in", value: [ category.id.to_s ] },
        { field: "priority", operator: "neq", value: "low" },
        { field: "channel", operator: "in", value: %w[email web] },
        { field: "subject", operator: "contains", value: "refund" },
        { field: "description", operator: "eq", value: "broken" },
        { field: "requester_email", operator: "contains", value: "@acme.com" }
      ],
      actions: [
        { type: "set_priority", value: "high" }, { type: "set_status", value: "open" },
        { type: "set_team", value: team.id }, { type: "set_assignee", value: agent.id.to_s },
        { type: "add_tag", value: "billing" }
      ]
    )

    expect(record).to be_valid
  end

  it "rejects unknown triggers" do
    expect(rule(trigger: "ticket_deleted")).not_to be_valid
  end

  it "requires conditions to be a list of field, operator and value" do
    [ "x", { field: "subject" }, [ "x" ], [ { field: "subject", operator: "eq" } ],
      [ { field: "subject", operator: "eq", value: "a", extra: 1 } ] ].each do |conditions|
      expect(rule(conditions: conditions)).not_to be_valid, conditions.inspect
    end
  end

  it "rejects unknown fields, unsupported operators and wrong value types" do
    [ condition("status", "eq", "open"), condition("subject", "matches", "a"),
      condition("priority", "contains", "hi"), condition("priority", "eq", "huge"),
      condition("channel", "in", "email"), condition("subject", "in", []),
      condition("subject", "eq", [ "a" ]), condition("subject", "contains", " "),
      condition("subject", "eq", 5), condition("category_id", "eq", "abc") ].each do |record|
      expect(record).not_to be_valid, record.conditions.inspect
    end
  end

  it "requires at least one well-formed action" do
    [ [], "x", [ "x" ], [ { type: "add_tag" } ], [ { type: "delete", value: 1 } ] ].each do |actions|
      expect(rule(actions: actions)).not_to be_valid, actions.inspect
    end
    [ action("set_priority", "huge"), action("set_status", "gone"), action("add_tag", "  "),
      action("add_tag", "a" * 41), action("set_team", "1abc") ].each do |record|
      expect(record).not_to be_valid, record.actions.inspect
    end
  end

  it "rejects ids from another organization, and customers or inactive staff as assignees" do
    other = create(:organization)
    records = [
      condition("category_id", "eq", create(:category, organization: other).id),
      action("set_team", create(:team, organization: other).id),
      action("set_assignee", create(:user, :agent, organization: other).id),
      action("set_assignee", create(:user, organization: organization).id),
      action("set_assignee", create(:user, :agent, :inactive, organization: organization).id)
    ]

    records.each { |record| expect(record).not_to be_valid }
  end

  it "can still be switched off after a referenced team is deleted" do
    team = create(:team, organization: organization)
    record = create(:automation_rule, organization: organization, actions: [ { type: "set_team", value: team.id } ])
    team.destroy!

    expect(record.reload.update(active: false)).to be(true)
  end
end
