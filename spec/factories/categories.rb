FactoryBot.define do
  factory :category do
    organization
    sequence(:name) { |n| "Category #{n}" }
    color { "#2563eb" }
  end
end
