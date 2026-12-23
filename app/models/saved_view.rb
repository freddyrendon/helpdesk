class SavedView < ApplicationRecord
  include SharedOrPersonal

  validates :name, presence: true, length: { maximum: 100 }
  validates :position, numericality: { only_integer: true, in: 0..1_000_000 }
  validate :filters_are_ticket_filters

  private
    # Filters become the ticket queue's query string: TicketFilter's keys, each
    # a plain value or a list of plain values.
    def filters_are_ticket_filters
      return errors.add(:filters, "must be an object") unless filters.is_a?(Hash)

      unknown = filters.keys.map(&:to_s) - TicketFilter::PARAM_KEYS
      errors.add(:filters, "has unknown keys: #{unknown.join(', ')}") if unknown.any?

      plain = filters.values.all? { |value| Array.wrap(value).all? { |item| item.is_a?(String) || item.is_a?(Numeric) } }
      errors.add(:filters, "values must be text, numbers or lists of them") unless plain
    end
end
