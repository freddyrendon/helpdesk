# Copies the demo template into a fresh sandbox organization for one visitor,
# in SQL: each table is one INSERT ... SELECT, with new ids taken from the
# tables' sequences up front and kept in a temporary old id → new id map, so
# foreign keys (and ids stored inside JSON) are rewritten in the same statement.
#
# - Every timestamp moves by one offset, so the newest template ticket lands
#   five minutes ago and SLA targets, solve times and notifications keep their
#   distances.
# - Emails become local+sb<hex>@domain (emails are unique across organizations);
#   the slug is acme-<hex> with the same six hex digits.
# - Attachments are new rows pointing at the template's blobs, which are shared.
# - Search vectors are copied as they are; they hold words, not ids.
# - The outbox starts empty: those emails were never sent from the sandbox.
#
#   SandboxCloner.call(template: Organization.find_by!(template: true))
class SandboxCloner
  ATTEMPTS = 3
  MAP = "sandbox_clone_ids".freeze
  NEWEST_TICKET_AGE = 5.minutes

  # In insert order: a table's references come before it. `from` selects the
  # template's rows (`src`), `refs` maps foreign key columns to their tables.
  ORG = "src.organization_id = :template".freeze
  TICKETS = "src.ticket_id IN (SELECT id FROM tickets WHERE organization_id = :template)".freeze
  TABLES = {
    "users" => { from: ORG },
    "teams" => { from: ORG },
    "categories" => { from: ORG },
    "tags" => { from: ORG },
    "sla_policies" => { from: ORG },
    "kb_categories" => { from: ORG },
    "automation_rules" => { from: ORG },
    "canned_responses" => { from: ORG, refs: { "user_id" => "users" } },
    "saved_views" => { from: ORG, refs: { "user_id" => "users" } },
    "kb_articles" => { from: ORG, refs: { "kb_category_id" => "kb_categories", "author_id" => "users" } },
    "article_votes" => { from: "src.kb_article_id IN (SELECT id FROM kb_articles WHERE organization_id = :template)",
                         refs: { "kb_article_id" => "kb_articles" } },
    "team_memberships" => { from: "src.team_id IN (SELECT id FROM teams WHERE organization_id = :template)",
                            refs: { "team_id" => "teams", "user_id" => "users" } },
    "tickets" => { from: ORG, refs: { "requester_id" => "users", "assignee_id" => "users", "team_id" => "teams",
                                      "category_id" => "categories", "sla_policy_id" => "sla_policies" } },
    "taggings" => { from: TICKETS, refs: { "tag_id" => "tags", "ticket_id" => "tickets" } },
    "ticket_messages" => { from: TICKETS, refs: { "ticket_id" => "tickets", "author_id" => "users" } },
    "ticket_events" => { from: TICKETS, refs: { "ticket_id" => "tickets", "actor_id" => "users" } },
    "notifications" => { from: ORG, refs: { "user_id" => "users", "ticket_id" => "tickets" } },
    "active_storage_attachments" => {
      from: "src.record_type = 'TicketMessage' AND src.record_id IN " \
            "(SELECT id FROM ticket_messages WHERE #{TICKETS.delete_prefix('src.')})",
      refs: { "record_id" => "ticket_messages" }
    }
  }.freeze

  # Organization tables left out: the outbox starts empty.
  SKIPPED = %w[outbound_emails].freeze
  # Id columns that keep pointing at the template's rows: blobs are shared.
  SHARED_IDS = %w[active_storage_attachments.blob_id].freeze

  # Ids inside ticket_events.data, by action: [key, table].
  EVENT_IDS = {
    "assigned" => [ %w[from users], %w[to users] ],
    "team_changed" => [ %w[from teams], %w[to teams] ],
    "category_changed" => [ %w[from categories], %w[to categories] ],
    "commented" => [ %w[message_id ticket_messages] ],
    "noted" => [ %w[message_id ticket_messages] ],
    "automation_applied" => [ %w[rule_id automation_rules] ]
  }.freeze
  # Ids inside automation rules and saved view filters.
  RULE_CONDITION_IDS = { "category_id" => "categories" }.freeze
  RULE_ACTION_IDS = { "set_team" => "teams", "set_assignee" => "users" }.freeze
  VIEW_FILTER_IDS = { "assignee_id" => "users", "requester_id" => "users", "team_id" => "teams",
                      "category_id" => "categories" }.freeze

  def self.call(template:) = new(template).call

  def initialize(template)
    raise ArgumentError, "#{template.slug} is not a template organization" unless template.template?

    @template = template
  end

  # A collision on the random slug or an email retries with new hex digits.
  def call
    attempts = 0
    begin
      Organization.transaction(requires_new: true) { clone(SecureRandom.hex(3)) }
    rescue ActiveRecord::RecordNotUnique
      retry if (attempts += 1) < ATTEMPTS
      raise
    end
  end

  private
    attr_reader :template, :sandbox, :offset

    def connection = Organization.connection

    def clone(hex)
      newest = template.tickets.maximum(:created_at)
      @offset = newest ? (Time.current - NEWEST_TICKET_AGE - newest) : 0
      @sandbox = create_organization(hex)

      execute("DROP TABLE IF EXISTS #{MAP}")
      execute("CREATE TEMPORARY TABLE #{MAP} (tbl text NOT NULL, old_id bigint NOT NULL, new_id bigint NOT NULL, " \
              "PRIMARY KEY (tbl, old_id)) ON COMMIT DROP")
      TABLES.each { |table, spec| copy(table, spec, hex) }
      remap_rules_and_views
      realign_sla_targets
      execute("DROP TABLE #{MAP}")
      sandbox
    end

    def create_organization(hex)
      attributes = template.attributes.except("id", "slug", "template", "sandbox", "last_active_at",
                                              "created_at", "updated_at")
      Organization.create!(attributes.merge(slug: "#{template.slug.delete_suffix('-demo')}-#{hex}",
                                            sandbox: true, template: false, last_active_at: Time.current))
    end

    def copy(table, spec, hex)
      where = spec[:from].gsub(":template", template.id.to_s)
      execute("INSERT INTO #{MAP} (tbl, old_id, new_id) SELECT #{quote(table)}, src.id, " \
              "nextval(pg_get_serial_sequence(#{quote(table)}, 'id')) FROM #{table} src WHERE #{where}")

      columns = connection.columns(table)
      names = columns.map { |column| connection.quote_column_name(column.name) }
      expressions = columns.map { |column| expression(table, column, spec.fetch(:refs, {}), hex) }
      execute("INSERT INTO #{table} (#{names.join(', ')}) SELECT #{expressions.join(', ')} " \
              "FROM #{table} src JOIN #{MAP} self ON self.tbl = #{quote(table)} AND self.old_id = src.id " \
              "WHERE #{where}")
    end

    def expression(table, column, refs, hex)
      name = column.name
      source = "src.#{connection.quote_column_name(name)}"
      if name == "id" then "self.new_id"
      elsif name == "organization_id" then sandbox.id.to_s
      elsif (target = refs[name]) then new_id(target, source)
      elsif name.end_with?("_id") && !SHARED_IDS.include?("#{table}.#{name}")
        # A new reference must be mapped, or the sandbox would point into the template.
        raise ArgumentError, "#{table}.#{name} is not mapped; add it to SandboxCloner::TABLES"
      elsif column.type == :datetime then "#{source} + #{interval}"
      elsif table == "users" && name == "email"
        "split_part(#{source}, '@', 1) || '+sb#{hex}@' || split_part(#{source}, '@', 2)"
      elsif table == "ticket_events" && name == "data" then event_data
      elsif table == "notifications" && name == "data" then notification_data
      else source
      end
    end

    def interval
      @interval ||= "interval '#{format('%.6f', offset)} seconds'"
    end

    # The new id for an old one (an id column, or JSON text of digits); NULL if none.
    def new_id(table, old)
      "(SELECT new_id FROM #{MAP} WHERE tbl = #{quote(table)} AND old_id = " \
        "CASE WHEN (#{old})::text ~ '^[0-9]+$' THEN (#{old})::text::bigint END)"
    end

    def json_id(table, old) = "COALESCE(to_jsonb(#{new_id(table, old)}), 'null'::jsonb)"

    # Replaces the id keys the event has; a missing key stays missing.
    def event_data
      cases = EVENT_IDS.map do |action, keys|
        values = keys.map { |key, table| "(#{quote(key)}, #{json_id(table, "src.data->>#{quote(key)}")})" }
        "WHEN src.action = #{quote(action)} THEN src.data || (SELECT COALESCE(jsonb_object_agg(k, v), '{}'::jsonb) " \
          "FROM (VALUES #{values.join(', ')}) AS ids(k, v) WHERE src.data ? k)"
      end
      "CASE #{cases.join(' ')} ELSE src.data END"
    end

    def notification_data
      "CASE WHEN jsonb_typeof(src.data->'actor') = 'object' AND src.data->'actor' ? 'id' " \
        "THEN jsonb_set(src.data, '{actor,id}', #{json_id('users', "src.data->'actor'->>'id'")}) ELSE src.data END"
    end

    # A handful of rows whose JSON lists are easier to rewrite in Ruby.
    def remap_rules_and_views
      ids = Hash.new do |hash, table|
        hash[table] = connection.select_rows("SELECT old_id, new_id FROM sandbox_clone_ids WHERE tbl = $1",
                                             "Sandbox Clone Ids", [ table ]).to_h { |old, new| [ old.to_i, new.to_i ] }
      end

      sandbox.automation_rules.each do |rule|
        conditions = rule.conditions.map do |condition|
          table = RULE_CONDITION_IDS[condition["field"]]
          table ? condition.merge("value" => remap(condition["value"], ids[table])) : condition
        end
        actions = rule.actions.map do |action|
          table = RULE_ACTION_IDS[action["type"]]
          table ? action.merge("value" => remap(action["value"], ids[table])) : action
        end
        rule.update_columns(conditions: conditions, actions: actions)
      end

      sandbox.saved_views.each do |view|
        filters = view.filters.to_h do |key, value|
          [ key, VIEW_FILTER_IDS[key] ? remap(value, ids[VIEW_FILTER_IDS[key]]) : value ]
        end
        view.update_columns(filters: filters.compact)
      end
    end

    # Shifting by an arbitrary offset moves due dates out of business hours.
    # Targets still running (no breach recorded, not met) are counted again from
    # the shifted created_at, as SlaCalculator would for a new ticket.
    def realign_sla_targets
      policies = sandbox.sla_policies.index_by(&:id)
      breached = TicketEvent.where(action: "sla_breached").select(:ticket_id)
      rows = sandbox.tickets.where(solved_at: nil).where.not(sla_policy_id: nil).where.not(id: breached)
                    .pluck(:id, :created_at, :sla_policy_id, :first_responded_at)
      values = rows.filter_map do |id, created_at, policy_id, responded_at|
        policy = policies[policy_id] or next
        first = responded_at ? nil : due_at(created_at, policy.first_response_minutes)
        "(#{id.to_i}, #{quote(first)}::timestamp, #{quote(due_at(created_at, policy.resolution_minutes))}::timestamp)"
      end
      return if values.empty?

      execute("UPDATE tickets SET first_response_due_at = COALESCE(v.first_due, tickets.first_response_due_at), " \
              "resolution_due_at = COALESCE(v.resolution_due, tickets.resolution_due_at) " \
              "FROM (VALUES #{values.join(', ')}) AS v(id, first_due, resolution_due) WHERE tickets.id = v.id")
    end

    def due_at(created_at, minutes)
      SlaCalculator.add_business_minutes(sandbox, created_at, minutes)
    rescue SlaCalculator::Unreachable
      nil
    end

    # Rewrites ids (Integers or digit Strings, alone or in lists, keeping their
    # type); anything else ("me", "none") stays. An id with no copy (the record
    # was deleted from the template) becomes nil, or leaves its list: never a
    # template id.
    def remap(value, ids)
      return value.filter_map { |item| remap(item, ids) } if value.is_a?(Array)
      return value unless value.to_s.match?(/\A\d+\z/)

      new = ids[value.to_i]
      value.is_a?(String) ? new&.to_s : new
    end

    def quote(value) = connection.quote(value)

    def execute(sql) = connection.execute(sql)
end
