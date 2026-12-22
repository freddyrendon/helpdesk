FactoryBot.define do
  factory :team do
    organization
    sequence(:name) { |n| "Team #{n}" }
  end
end
