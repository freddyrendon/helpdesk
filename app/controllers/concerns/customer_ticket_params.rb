# What a customer may set when opening a ticket.
module CustomerTicketParams
  extend ActiveSupport::Concern

  CUSTOMER_CREATE_FIELDS = %i[subject description priority category_id].freeze

  private
    def customer_create_attributes
      attributes = permitted(*CUSTOMER_CREATE_FIELDS).to_h
      # Another organization's category is a 404.
      Current.organization.categories.find(attributes["category_id"]) if attributes["category_id"].present?
      if attributes["priority"].present? && !Ticket::CUSTOMER_PRIORITIES.include?(attributes["priority"])
        ticket = Ticket.new
        ticket.errors.add(:priority, "is not available")
        raise ActiveRecord::RecordInvalid, ticket
      end
      attributes.merge(requester_id: Current.user.id)
    end
end
