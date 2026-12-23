FactoryBot.define do
  factory :organization do
    sequence(:name) { |n| "Organization #{n}" }

    # Like a registered organization, every factory one has the default SLA policies.
    after(:create) do |organization|
      SlaPolicy::DEFAULTS.each { |priority, minutes| organization.sla_policies.create!(priority: priority, **minutes) }
    end
  end
end
