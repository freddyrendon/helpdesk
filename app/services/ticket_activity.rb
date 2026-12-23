# Live updates and notifications for ticket changes. TicketUpdater's hook
# (config/initializers/ticket_hooks_notifications.rb) records each change here
# while the ticket's transaction is open; once the outermost transaction
# commits, each changed ticket is dispatched once:
#
# - `org:<organization id>` (staff): {type: "ticket.created" | "ticket.updated", ticket}
# - `ticket:<id>:staff`: {type: "ticket.updated", ticket, messages, events}, every message and event of the change
# - `ticket:<id>:public` (the requester): {type: "ticket.updated", ticket, messages}, customer fields and
#   public messages only, sent only when the change shows to customers
# - NotifyJob, once, with the change's event ids
#
# Automation's nested TicketUpdater calls join the same transaction and so the
# same dispatch. A rolled-back change dispatches nothing.
class TicketActivity
  # Events that change what a customer sees of their ticket.
  PUBLIC_ACTIONS = %w[created status_changed priority_changed assigned category_changed commented csat_submitted].freeze
  MESSAGE_ACTIONS = %w[commented noted].freeze
  STATE_KEY = :ticket_activity

  class << self
    # The TicketUpdater hook.
    def record(ticket, events, _actor)
      return if events.empty?

      transaction = ActiveRecord::Base.current_transaction
      return dispatch_all(ticket.id => events.map(&:id)) unless transaction.open?

      changes_for(transaction)[ticket.id].concat(events.map(&:id))
    end

    private
      # Pending changes ({ticket id => event ids}) of an open transaction,
      # dispatched when it commits and dropped when it rolls back.
      def changes_for(transaction)
        pending = (ActiveSupport::IsolatedExecutionState[STATE_KEY] ||= {}.compare_by_identity)
        pending[transaction] ||= begin
          transaction.after_commit { dispatch_all(pending.delete(transaction)) }
          transaction.after_rollback { pending.delete(transaction) }
          Hash.new { |hash, id| hash[id] = [] }
        end
      end

      def dispatch_all(changes)
        changes&.each do |ticket_id, event_ids|
          new(ticket_id, event_ids).dispatch
        rescue StandardError => e
          # The change is committed; a failed live update must not fail the request.
          Rails.error.report(e, context: { ticket_id: ticket_id })
        end
      end
  end

  def initialize(ticket_id, event_ids)
    @ticket = Ticket.includes(:requester, :assignee, :team, :category, :tags).find_by(id: ticket_id)
    @event_ids = event_ids.uniq.sort
  end

  def dispatch
    return unless @ticket

    # From the first recorded event on, so events written outside the hooks
    # (automation_applied) are included.
    events = @ticket.events.where(id: @event_ids.first..).chronological.includes(:actor).to_a
    messages = messages_of(events)
    broadcast_to_staff(events, messages)
    if events.any? { |event| PUBLIC_ACTIONS.include?(event.action) }
      broadcast_to_requester(messages.reject(&:internal?))
    end
    NotifyJob.perform_later(@ticket.id, @event_ids)
  end

  private
    def broadcast_to_staff(events, messages)
      type = events.any? { |event| event.action == "created" } ? "ticket.created" : "ticket.updated"
      ActionCable.server.broadcast("org:#{@ticket.organization_id}",
                                   { type: type, ticket: render_json("api/v1/tickets/ticket", ticket: @ticket, staff: true) })
      ActionCable.server.broadcast("ticket:#{@ticket.id}:staff", {
        type: "ticket.updated",
        ticket: render_json("api/v1/tickets/ticket_detail", ticket: @ticket, staff: true),
        messages: messages.map { |message| render_message(message, staff: true) },
        events: events.map { |event| render_json("api/v1/tickets/event", event: event) }
      })
    end

    def broadcast_to_requester(messages)
      ActionCable.server.broadcast("ticket:#{@ticket.id}:public", {
        type: "ticket.updated",
        ticket: render_json("api/v1/tickets/ticket_detail", ticket: @ticket, staff: false),
        messages: messages.map { |message| render_message(message, staff: false) }
      })
    end

    def messages_of(events)
      ids = events.filter_map { |event| event.data["message_id"] if MESSAGE_ACTIONS.include?(event.action) }
      @ticket.messages.where(id: ids).chronological.includes(:author).with_attached_attachments.to_a
    end

    def render_message(message, staff:)
      render_json("api/v1/ticket_messages/message", message: message, staff: staff)
    end

    def render_json(partial, locals)
      JSON.parse(Api::V1::BaseController.render(partial: partial, locals: locals, formats: [ :json ]))
    end
end
