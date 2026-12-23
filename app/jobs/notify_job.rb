# Notifies people about one change to a ticket (TicketActivity enqueues it once
# per change with all its event ids; the sla.breached subscriber with one).
# Creates in-app Notifications for staff, streams them on `user:<id>`, and
# sends TicketMailer emails. Nobody hears about their own actions, inactive
# users hear nothing, and each person gets at most one notification of a kind.
#
# - assigned (or created already assigned): the assignee, notification + email
# - created, unassigned with a team: the team's staff, "new_ticket" + email
# - public reply or internal note: the assignee, "replied"; staff named as
#   @handle (their email's local part, less a demo sandbox's +sb<hex> suffix) "mentioned" instead
# - public staff reply: the requester, email only
# - solved: the requester, email only
# - sla_breached: the assignee and the organization's leads and admins
class NotifyJob < ApplicationJob
  queue_as :default

  MENTION = /(?<![\w.])@([a-z0-9][a-z0-9._%+-]*)/i

  def perform(ticket_id, event_ids)
    @ticket = Ticket.includes(:organization, :requester, :assignee, :team).find_by(id: ticket_id)
    return unless @ticket

    @notifications = {}
    @emails = {}
    @ticket.events.where(id: Array(event_ids)).chronological.includes(:actor).each { |event| plan(event) }

    deliver_notifications
    @emails.each_value(&:deliver_now)
  end

  private
    attr_reader :ticket

    def plan(event)
      case event.action
      when "created" then plan_created(event)
      when "assigned" then plan_assigned(event) if event.data["to"] == ticket.assignee_id
      when "commented", "noted" then plan_message(event)
      when "status_changed" then plan_solved(event) if event.data["to"] == "solved" && ticket.status_solved?
      when "sla_breached" then plan_sla_breach(event)
      end
    end

    def plan_created(event)
      return plan_assigned(event) if ticket.assignee
      return unless ticket.team

      ticket.team.members.where(active: true, role: User::STAFF_ROLES).find_each do |member|
        notify(member, "new_ticket", event) && email(:new_ticket, member)
      end
    end

    def plan_assigned(event)
      notify(ticket.assignee, "assigned", event) && email(:assigned, ticket.assignee)
    end

    def plan_message(event)
      message = ticket.messages.includes(:author).find_by(id: event.data["message_id"])
      return unless message

      excerpt = { "excerpt" => message.body.truncate(140), "internal" => message.internal? }
      mentioned = message.author.staff? ? mentioned_staff(message.body) : []
      mentioned.each { |user| notify(user, "mentioned", event, excerpt) }
      notify(ticket.assignee, "replied", event, excerpt) unless mentioned.include?(ticket.assignee)
      email(:replied, ticket.requester, message: message) if message.author.staff? && !message.internal?
    end

    def plan_solved(event)
      email(:solved, ticket.requester) unless event.actor == ticket.requester
    end

    def plan_sla_breach(event)
      leads = ticket.organization.users.where(active: true, role: %w[lead admin]).to_a
      [ ticket.assignee, *leads ].each { |user| notify(user, "sla_breached", event, "sla" => event.data["kind"]) }
    end

    def mentioned_staff(body)
      handles = body.scan(MENTION).flatten.map { |handle| handle.delete_suffix(".").downcase }.uniq
      return [] if handles.empty?

      ticket.organization.users.where(active: true, role: User::STAFF_ROLES)
            .where("lower(regexp_replace(split_part(users.email, '@', 1), '\\+sb[0-9a-f]{6}$', '')) IN (?)", handles).to_a
    end

    # Plans one notification per user and kind; returns whether it was planned.
    def notify(user, kind, event, data = {})
      return false unless user&.active? && user.staff? && user != event.actor
      return false if @notifications.key?([ user.id, kind ])

      actor = event.actor && { "id" => event.actor.id, "name" => event.actor.name }
      @notifications[[ user.id, kind ]] = { user: user, kind: kind, data: { "actor" => actor }.compact.merge(data) }
      true
    end

    def email(action, recipient, **params)
      return unless recipient&.active?

      @emails[[ action, recipient.id ]] ||= TicketMailer.with(ticket: ticket, recipient: recipient, **params)
                                                        .public_send(action)
    end

    def deliver_notifications
      notifications = Notification.transaction do
        @notifications.values.map do |attributes|
          Notification.create!(organization: ticket.organization, ticket: ticket, **attributes)
        end
      end
      notifications.each do |notification|
        ActionCable.server.broadcast("user:#{notification.user_id}", {
          type: "notification.created",
          notification: JSON.parse(Api::V1::BaseController.render(
            partial: "api/v1/notifications/notification", locals: { notification: notification }, formats: [ :json ]
          ))
        })
      end
    end
end
