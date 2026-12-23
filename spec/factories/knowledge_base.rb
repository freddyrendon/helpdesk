FactoryBot.define do
  factory :kb_category do
    organization
    sequence(:name) { |n| "KB category #{n}" }
  end

  factory :kb_article do
    organization
    author { association :user, :lead, organization: organization }
    sequence(:title) { |n| "Article #{n}" }
    body { "Some **markdown** help." }

    trait(:published) { status { "published" } }
  end
end
