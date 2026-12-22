class TicketMessage < ApplicationRecord
  belongs_to :ticket
  belongs_to :author, class_name: "User"

  scope :visible_to_customers, -> { where(internal: false) }
  scope :chronological, -> { order(:created_at, :id) }

  validates :body, presence: true
  validate :author_belongs_to_the_tickets_organization
  validate :customers_cannot_write_notes

  after_create :count_message
  after_destroy :uncount_message
  after_save { Ticket.refresh_search_vectors(ticket_id) if saved_change_to_body? || saved_change_to_internal? }
  after_destroy { Ticket.refresh_search_vectors(ticket_id) }

  private
    def author_belongs_to_the_tickets_organization
      return unless author && ticket
      return if author.organization_id == ticket.organization_id

      errors.add(:author, "must belong to the same organization")
    end

    def customers_cannot_write_notes
      errors.add(:internal, "notes are for staff only") if internal? && author && !author.staff?
    end

    def count_message
      Ticket.update_counters(ticket_id, **counter_changes(1))
    end

    def uncount_message
      Ticket.update_counters(ticket_id, **counter_changes(-1))
    end

    def counter_changes(delta)
      { messages_count: delta, public_messages_count: internal? ? 0 : delta }
    end
end
