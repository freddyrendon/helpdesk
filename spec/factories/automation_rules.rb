FactoryBot.define do
  factory :automation_rule do
    organization
    sequence(:name) { |n| "Rule #{n}" }
    trigger { "ticket_created" }
    conditions { [] }
    actions { [ { type: "add_tag", value: "auto" } ] }
  end
end
