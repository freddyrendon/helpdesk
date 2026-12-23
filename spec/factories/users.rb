FactoryBot.define do
  factory :user do
    organization
    sequence(:name) { |n| "User #{n}" }
    sequence(:email) { |n| "user#{n}@example.com" }
    password { "password123" }
    role { "customer" }

    trait(:agent) { role { "agent" } }
    trait(:lead) { role { "lead" } }
    trait(:admin) { role { "admin" } }
    trait(:inactive) { active { false } }
  end
end
