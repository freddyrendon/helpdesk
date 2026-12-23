class Tagging < ApplicationRecord
  belongs_to :tag
  belongs_to :ticket

  validates :tag_id, uniqueness: { scope: :ticket_id }
  validate :tag_belongs_to_the_tickets_organization

  private
    def tag_belongs_to_the_tickets_organization
      return unless tag && ticket
      return if tag.organization_id == ticket.organization_id

      errors.add(:tag, "must belong to the same organization")
    end
end
