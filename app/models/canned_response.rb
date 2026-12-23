class CannedResponse < ApplicationRecord
  include SharedOrPersonal

  PLACEHOLDER = /\{\{[^{}]+\}\}/

  validates :title, presence: true, length: { maximum: 100 }
  validates :body, presence: true, length: { maximum: TEXT_LIMIT }

  # The body with its placeholders filled in for a ticket. Unknown ones stay.
  def body_for(ticket, agent:)
    requester = ticket.requester.name
    values = {
      "{{requester.name}}" => requester,
      "{{requester.first_name}}" => requester.split.first.to_s,
      "{{ticket.number}}" => ticket.number.to_s,
      "{{agent.name}}" => agent.name,
      "{{organization.name}}" => ticket.organization.name
    }
    body.gsub(PLACEHOLDER) { |placeholder| values.fetch(placeholder, placeholder) }
  end
end
