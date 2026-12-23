# "When a ticket is created/updated and every condition holds, do the actions."
# AutomationRunner applies them.
class AutomationRule < ApplicationRecord
  include TenantScoped

  TRIGGERS = %w[ticket_created ticket_updated].freeze
  # The operators each condition field supports.
  FIELD_OPERATORS = {
    "category_id" => %w[eq neq in],
    "priority" => %w[eq neq in],
    "channel" => %w[eq neq in],
    "subject" => %w[eq neq contains in],
    "description" => %w[eq neq contains in],
    "requester_email" => %w[eq neq contains in]
  }.freeze
  ACTION_TYPES = %w[set_priority set_team set_assignee add_tag set_status].freeze
  MAX_ITEMS = 20

  enum :trigger, TRIGGERS.index_by(&:itself), validate: true, prefix: true

  scope :active, -> { where(active: true) }
  scope :ordered, -> { order(:position, :id) }

  validates :name, presence: true, length: { maximum: 100 }
  # Checked on change only, so deleting a referenced record never locks a rule.
  validate :conditions_are_well_formed, if: -> { new_record? || will_save_change_to_conditions? }
  validate :actions_are_well_formed, if: -> { new_record? || will_save_change_to_actions? }

  private
    def conditions_are_well_formed
      unless list_of_hashes?(conditions, %w[field operator value])
        return errors.add(:conditions, "must be a list of up to #{MAX_ITEMS} {field, operator, value}")
      end

      conditions.each_with_index do |condition, index|
        errors.add(:conditions, "item #{index + 1} is not valid") unless valid_condition?(condition)
      end
    end

    def actions_are_well_formed
      unless list_of_hashes?(actions, %w[type value]) && actions.any?
        return errors.add(:actions, "must be a list of 1 to #{MAX_ITEMS} {type, value}")
      end

      actions.each_with_index do |action, index|
        errors.add(:actions, "item #{index + 1} is not valid") unless valid_action?(action)
      end
    end

    def list_of_hashes?(list, keys)
      list.is_a?(Array) && list.size <= MAX_ITEMS &&
        list.all? { |item| item.is_a?(Hash) && item.keys.sort == keys.sort }
    end

    def valid_condition?(condition)
      field, operator, value = condition.values_at("field", "operator", "value")
      return false unless FIELD_OPERATORS[field]&.include?(operator)
      return valid_operand?(field, value) unless operator == "in"

      value.is_a?(Array) && value.any? && value.all? { |item| valid_operand?(field, item) }
    end

    def valid_operand?(field, value)
      case field
      when "category_id" then id?(value) && organization.categories.exists?(id: value)
      when "priority" then Ticket::PRIORITIES.include?(value)
      when "channel" then Ticket::CHANNELS.include?(value)
      else value.is_a?(String) && value.present?
      end
    end

    def valid_action?(action)
      type, value = action.values_at("type", "value")
      case type
      when "set_priority" then Ticket::PRIORITIES.include?(value)
      when "set_status" then Ticket::STATUSES.include?(value)
      when "set_team" then id?(value) && organization.teams.exists?(id: value)
      when "set_assignee" then id?(value) && organization.users.find_by(id: value, active: true)&.staff?
      when "add_tag" then value.is_a?(String) && Tag.normalize(value).first&.length&.between?(1, 40)
      else false
      end
    end

    # An Integer or all digits, so "5abc" is never cast to 5.
    def id?(value)
      value.to_s.match?(/\A\d+\z/) && (value.is_a?(Integer) || value.is_a?(String))
    end
end
