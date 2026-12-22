FactoryBot.define do
  factory :ticket do
    organization
    requester { association :user, organization: organization }
    sequence(:subject) { |n| "Ticket subject #{n}" }
    description { "Something is not working." }

    trait(:open) { status { "open" } }
    trait(:solved) { status { "solved" } }
  end

  factory :ticket_message do
    ticket
    author { ticket.requester }
    body { "A reply" }

    trait(:internal) { internal { true } }
  end

  factory :ticket_event do
    ticket
    action { "created" }
  end
end
