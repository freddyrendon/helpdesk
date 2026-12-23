# The single path for creating tickets, changing their fields and adding
# messages. Every change writes TicketEvents and then runs the hooks.
#
# Hooks are callables `->(ticket, events, actor) {}`, run inside the ticket's
# transaction after its events are written (an exception rolls the change back;
# defer slow side effects with perform_later). Features register theirs in
# config/initializers/ticket_hooks_<name>.rb, inside `to_prepare` so code
# reloading in development keeps them:
#
#   Rails.application.config.to_prepare do
#     TicketUpdater.hooks << ->(ticket, events, actor) { ... }
#   end
class TicketUpdater
  TRACKED = {
    "status" => "status_changed",
    "priority" => "priority_changed",
    "assignee_id" => "assigned",
    "team_id" => "team_changed",
    "category_id" => "category_changed"
  }.freeze
  # For these, events also record names, so the timeline survives renames and deletes.
  NAMED = { "assignee_id" => User, "team_id" => Team, "category_id" => Category }.freeze
  FIELDS = %i[subject description status priority channel assignee_id team_id category_id].freeze

  @hooks = []

  class << self
    attr_reader :hooks

    # Runs the block with `replacement` as the hooks, then restores the old ones.
    def with_hooks(replacement)
      previous = @hooks
      @hooks = replacement
      yield
    ensure
      @hooks = previous
    end

    # attrs: the ticket's fields plus `requester` or `requester_id`, and `tags` (names).
    def create(organization, attrs, actor:)
      attrs = attrs.to_h.symbolize_keys
      tags = attrs.delete(:tags)
      new(organization.tickets.new(attrs), actor: actor).save_new(tags: tags)
    end
  end

  attr_reader :ticket, :actor

  def initialize(ticket, actor:)
    @ticket = ticket
    @actor = actor
  end

  # Inserts the new ticket given to the constructor; use TicketUpdater.create.
  def save_new(tags: nil)
    Ticket.transaction do
      ticket.last_activity_at = Time.current
      ticket.save!
      events = [ record("created", channel: ticket.channel, priority: ticket.priority) ]
      events.concat(change_tags(add: tags))
      run_hooks(events)
    end
    ticket
  end

  # attrs: any of FIELDS, plus `add_tags` and `remove_tags` (names).
  def call(attrs)
    attrs = attrs.to_h.symbolize_keys
    Ticket.transaction do
      ticket.lock!
      ticket.assign_attributes(attrs.slice(*FIELDS))
      changes = ticket.changes_to_save.slice(*TRACKED.keys)
      ticket.last_activity_at = Time.current
      ticket.save!

      events = changes.map { |field, (from, to)| record(TRACKED[field], change_data(field, from, to)) }
      events.concat(change_tags(add: attrs[:add_tags], remove: attrs[:remove_tags]))
      run_hooks(events)
    end
    ticket
  end

  # A public reply or internal note. A customer's reply reopens a pending or
  # solved ticket; the first public staff reply stamps first_responded_at and
  # moves a new ticket to open. Staff may pass `status` to set it in the same
  # change ("send and solve"). TicketMessage validates the attachments.
  def add_message(body:, internal: false, attachments: [], status: nil, ai_generated: false)
    Ticket.transaction do
      ticket.lock!
      message = ticket.messages.new(author: actor, body: body, internal: internal, ai_generated: ai_generated)
      message.attachments = attachments if attachments.present?
      message.save!

      events = [ record(message.internal? ? "noted" : "commented", message_id: message.id) ]
      events.concat(apply_reply_effects(message, status))
      run_hooks(events)
      message
    end
  end

  # The requester's rating of a solved ticket, given once.
  def submit_csat(score:, comment: nil)
    Ticket.transaction do
      ticket.lock!
      reject!("Ticket must be solved to rate") unless ticket.status_solved? || ticket.status_closed?
      reject!("Ticket has already been rated") if ticket.csat_score

      score = Ticket.parse_csat_score(score)
      reject!("Score must be a whole number from 1 to 5") unless score
      comment = comment.to_s.strip.presence
      if comment && comment.length > Ticket::CSAT_COMMENT_LIMIT
        reject!("Comment is too long (maximum is #{Ticket::CSAT_COMMENT_LIMIT} characters)")
      end

      ticket.update!(csat_score: score, csat_comment: comment, last_activity_at: Time.current)
      run_hooks([ record("csat_submitted", score: score) ])
    end
    ticket
  end

  private
    def reject!(message)
      ticket.errors.add(:base, message)
      raise ActiveRecord::RecordInvalid, ticket
    end

    def apply_reply_effects(message, status)
      now = Time.current
      unless message.internal?
        ticket.last_activity_at = now
        ticket.first_responded_at ||= now if actor.staff?
      end
      ticket.status = next_status(message, status)
      status_change = ticket.changes_to_save["status"]
      ticket.save!
      status_change ? [ record("status_changed", from: status_change.first, to: status_change.last) ] : []
    end

    def next_status(message, requested)
      return requested if requested.present? && actor.staff?
      return ticket.status if message.internal?
      return "open" if actor.staff? && ticket.status_new?
      return "open" if !actor.staff? && Ticket::REOPENABLE.include?(ticket.status)

      ticket.status
    end

    def change_tags(add: nil, remove: nil)
      events = []
      added = Tag.normalize(add) - ticket.tags.pluck(:name)
      if added.any?
        added.each { |name| ticket.taggings.create!(tag: find_or_create_tag(name)) }
        events << record("tagged", tags: added)
      end

      removed = ticket.tags.where(name: Tag.normalize(remove)).pluck(:name)
      if removed.any?
        ticket.taggings.joins(:tag).where(tags: { name: removed }).delete_all
        events << record("untagged", tags: removed)
      end
      ticket.tags.reset
      events
    end

    # The savepoint keeps the ticket's transaction usable if a concurrent request
    # created the same tag first.
    def find_or_create_tag(name)
      tags = ticket.organization.tags
      tags.find_by(name: name) || Tag.transaction(requires_new: true) { tags.create!(name: name) }
    rescue ActiveRecord::RecordNotUnique
      tags.find_by!(name: name)
    end

    def change_data(field, from, to)
      data = { from: from, to: to }
      return data unless (model = NAMED[field])

      names = model.where(id: [ from, to ].compact).pluck(:id, :name).to_h
      data.merge(from_name: names[from], to_name: names[to])
    end

    def record(action, data = {})
      ticket.events.create!(action: action, actor: actor, data: data)
    end

    def run_hooks(events)
      self.class.hooks.each { |hook| hook.call(ticket, events, actor) }
    end
end
