# Runs the organization's active rules for a trigger, in position order. Each
# rule sees the changes made by the ones before it. Rule actions go through
# TicketUpdater (so events and SLA hooks apply) but never trigger rules again.
class AutomationRunner
  CHANGE_ACTIONS = %w[status_changed priority_changed assigned team_changed category_changed tagged untagged].freeze

  class << self
    # The trigger for a TicketUpdater change, or nil (e.g. a message alone).
    def trigger_for(events)
      actions = events.map(&:action)
      return "ticket_created" if actions.include?("created")

      "ticket_updated" if actions.intersect?(CHANGE_ACTIONS)
    end

    def run(ticket, trigger)
      return if Current.automation_depth.to_i.positive?

      Current.set(automation_depth: 1) do
        ticket.organization.automation_rules.active.where(trigger: trigger).ordered.each do |rule|
          apply(rule, ticket) if rule.conditions.all? { |condition| matches?(ticket, condition) }
        end
      end
    end

    private
      def matches?(ticket, condition)
        field, operator, value = condition.values_at("field", "operator", "value")
        # Ids compare as strings, text ignoring case.
        actual = field_value(ticket, field).to_s.downcase
        expected = Array(value).map { |item| item.to_s.downcase }

        case operator
        when "eq", "in" then expected.include?(actual)
        when "neq" then !expected.include?(actual)
        when "contains" then expected.any? { |item| actual.include?(item) }
        else false
        end
      end

      def field_value(ticket, field)
        field == "requester_email" ? ticket.requester.email : ticket.public_send(field)
      end

      def apply(rule, ticket)
        ticket.events.create!(action: "automation_applied", data: { rule_id: rule.id, rule_name: rule.name })
        changes = changes_for(rule, ticket.organization)
        TicketUpdater.new(ticket, actor: nil).call(changes) if changes.any?
      end

      # Actions whose team or assignee has since gone (or left staff) are skipped.
      def changes_for(rule, organization)
        rule.actions.each_with_object({}) do |action, changes|
          value = action["value"]
          case action["type"]
          when "set_priority" then changes[:priority] = value
          when "set_status" then changes[:status] = value
          when "add_tag" then (changes[:add_tags] ||= []) << value
          when "set_team"
            team = organization.teams.find_by(id: value)
            changes[:team_id] = team.id if team
          when "set_assignee"
            user = organization.users.find_by(id: value, active: true)
            changes[:assignee_id] = user.id if user&.staff?
          end
        end
      end
  end
end
