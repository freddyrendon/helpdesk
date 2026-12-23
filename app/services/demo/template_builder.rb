module Demo
  # Builds the demo template: "Acme Cloud" (slug acme-demo), a SaaS company's help
  # desk with three teams, ten staff, ~50 customers and ~400 tickets over 90 days.
  # SandboxCloner copies it for every demo visitor, shifting its times to "now",
  # so the template itself is never signed in to (its users' passwords are random
  # and never disclosed) and SlaBreachJob leaves it alone.
  #
  # Choices are seeded (SEED), so every build has the same people, tickets and
  # conversations; times are relative to the build. Conversations and the help
  # center are hand-written in db/demo/*.yml. Rows go in with insert_all and
  # explicit timestamps, not through TicketUpdater, because they are history.
  #
  #   Demo::TemplateBuilder.call                 # the template, built if missing
  #   Demo::TemplateBuilder.call(rebuild: true)  # purges and builds it again
  class TemplateBuilder
    SLUG = "acme-demo".freeze
    NAME = "Acme Cloud".freeze
    SEED = 42
    TICKET_COUNT = 400
    DAYS = 90
    STAFF_DOMAIN = "acmecloud.example".freeze
    CONTENT = Rails.root.join("db/demo")
    MAX_MESSAGES = 7 # after the description, so threads are 1 to 8 posts long
    CLOSE_AFTER = 3.days # solved tickets are not closed sooner than this

    TEAMS = {
      "Support" => "Front-line help for every customer: accounts, how-tos and feature requests.",
      "Billing" => "Invoices, payments, refunds and plan changes.",
      "Engineering Escalations" => "API errors, bugs and incidents that need an engineer's eyes."
    }.freeze

    # name, role, title, teams, demo persona
    STAFF = [
      [ "Alex Morgan", "admin", "Head of Customer Experience", [], "admin" ],
      [ "Priya Shah", "lead", "Support Team Lead", [ "Support" ], "lead" ],
      [ "Marcus Reed", "lead", "Escalations & Billing Lead", [ "Engineering Escalations", "Billing" ], nil ],
      [ "Dana Kim", "agent", "Senior Support Engineer", [ "Support", "Engineering Escalations" ], "agent" ],
      [ "Jordan Ellis", "agent", "Support Specialist", [ "Support" ], nil ],
      [ "Grace Chen", "agent", "Support Specialist", [ "Support" ], nil ],
      [ "Ethan Brooks", "agent", "Support Specialist", [ "Support" ], nil ],
      [ "Sofia Alvarez", "agent", "Billing Specialist", [ "Billing" ], nil ],
      [ "Omar Haddad", "agent", "Billing Specialist", [ "Billing" ], nil ],
      [ "Hannah Lee", "agent", "Technical Support Engineer", [ "Engineering Escalations" ], nil ]
    ].freeze
    CUSTOMER_PERSONA = { name: "Maria Lopez", company: "Brightpath Logistics", domain: "brightpath.example",
                         title: "Operations Manager" }.freeze
    CUSTOMER_COUNT = 50
    COMPANY_COUNT = 16

    STATUS_WEIGHTS = { "solved" => 38, "closed" => 22, "open" => 15, "pending" => 10, "new" => 10,
                       "on_hold" => 5 }.freeze
    # How long ago (days) tickets in each status were opened.
    AGE_DAYS = { "new" => 0.0..2.5, "open" => 0.1..12.0, "pending" => 0.5..14.0, "on_hold" => 2.0..30.0,
                 "solved" => 0.3..DAYS.to_f, "closed" => 7.0..DAYS.to_f }.freeze
    PRIORITY_WEIGHTS = { "low" => 20, "normal" => 48, "high" => 23, "urgent" => 9 }.freeze
    OUTAGE_PRIORITY_WEIGHTS = { "normal" => 20, "high" => 55, "urgent" => 25 }.freeze
    CHANNEL_WEIGHTS = { "web" => 45, "email" => 35, "chat" => 12, "phone" => 8 }.freeze
    CSAT_WEIGHTS = { 5 => 55, 4 => 28, 3 => 10, 2 => 4, 1 => 3 }.freeze
    CSAT_RATE = 0.4
    # Breaches made on purpose; a few more happen on their own.
    BREACH_RATE = 0.11
    # Days ago that an incident started; most outage reports cluster just after one.
    INCIDENTS = [ 61.3, 33.6, 9.4 ].freeze

    CSAT_COMMENTS = {
      5 => [ "Fast and friendly, thank you!", "Dana was fantastic.", "Solved in minutes, amazing support.",
             "Clear explanation and quick fix." ],
      4 => [ "Good help, took a little while to get a first answer.", "Sorted out, thanks." ],
      3 => [ "Got there in the end, but I had to explain the problem twice." ],
      2 => [ "Took far too long for a billing question." ],
      1 => [ "Our whole team was blocked for hours." ]
    }.freeze
    ON_HOLD_REPLY = "I've escalated this to our engineering team and put the ticket on hold while they " \
                    "investigate. I'll update you here as soon as I hear back.".freeze
    ON_HOLD_NOTE = "On hold pending ENG-{{eng}}. Engineering estimate: next sprint.".freeze
    FOLLOW_UP = "Any update on this? It's still affecting our team.".freeze
    LEAD_NOTE = "@dana.kim this account is on the enterprise renewal list, please keep a close eye on it.".freeze

    BROWSERS = [ "Chrome 131 on macOS", "Edge 131 on Windows 11", "Firefox 133 on Ubuntu", "Safari 18 on macOS" ].freeze
    ENDPOINTS = %w[/v2/projects /v2/search /v2/records/bulk /v2/exports /v2/users].freeze
    REGIONS = %w[us-east-1 eu-west-1 us-west-2].freeze
    PLANS = %w[Growth Business Enterprise].freeze
    OUTAGE_KEYWORD = "outage".freeze # the "Escalate outage reports" rule's subject condition

    CANNED = [
      [ "Greeting", "Hi {{requester.first_name}},\n\nThanks for contacting {{organization.name}} support! " \
                    "I'm looking into this now and will get back to you shortly.\n\n{{agent.name}}" ],
      [ "Need more details", "Hi {{requester.first_name}},\n\nTo dig into this, could you send:\n\n" \
                             "- the steps that lead to the problem,\n- a screenshot or the exact error message,\n" \
                             "- the time it last happened (with time zone).\n\nThanks!" ],
      [ "Password reset steps", "Hi {{requester.first_name}},\n\nYou can reset your password from the sign-in page " \
                                "with **Forgot password?**. The link is valid for 60 minutes. If the email doesn't " \
                                "arrive, ask IT to allowlist no-reply@acmecloud.example." ],
      [ "Refund processed", "Hi {{requester.first_name}},\n\nI've processed your refund. It will appear on your " \
                            "statement within 5–10 business days. Your ticket reference is {{ticket.number}}." ],
      [ "Escalated to engineering", "Hi {{requester.first_name}},\n\nI've escalated this to our engineering team " \
                                    "with everything you've sent. I'll update you here as soon as I hear back." ],
      [ "Known incident", "Hi {{requester.first_name}},\n\nWe're aware of an ongoing incident and our engineers " \
                          "are working on it. Live updates: status.acmecloud.example. Sorry for the disruption!" ],
      [ "Feature request logged", "Hi {{requester.first_name}},\n\nThanks for the suggestion! I've logged it with " \
                                  "our product team, together with your use case." ],
      [ "Closing: no response", "Hi {{requester.first_name}},\n\nWe haven't heard back in a while, so I'm closing " \
                                "this ticket. Just reply to reopen it any time.\n\n{{agent.name}}" ]
    ].freeze

    # Messages whose text mentions a file get one (a few of each).
    FILES = {
      "Attached the SAML trace" => [ "saml-trace.txt", "text/plain" ],
      "I've attached a statement" => [ "statement.csv", "text/csv" ],
      "Screenshot of what our agents see is attached" => [ "error-502.png", "image/png" ]
    }.freeze
    PER_FILE = 3

    def self.call(rebuild: false)
      existing = Organization.find_by(slug: SLUG)
      raise ArgumentError, "#{SLUG} is taken by an organization that is not the demo template" if existing && !existing.template?
      return existing if existing && !rebuild

      existing&.purge!
      new.build
    end

    def build
      previous_random = Faker::Config.random
      Faker::Config.random = Random.new(SEED)
      Faker::UniqueGenerator.clear
      @rng = Random.new(SEED)
      @now = Time.current.change(usec: 0)

      Organization.transaction do
        create_organization
        create_people
        create_taxonomy
        create_automations
        create_tickets
        create_notifications
        create_knowledge_base
        create_canned_responses
        create_saved_views
      end
      attach_files
      @organization
    ensure
      Faker::Config.random = previous_random
    end

    private
      attr_reader :organization, :rng, :now

      def content(name) = YAML.load_file(CONTENT.join("#{name}.yml"))

      def pick(weights)
        target = rng.rand * weights.values.sum
        weights.each { |value, weight| return value if (target -= weight) < 0 }
        weights.keys.last
      end

      def next_ids(model, count)
        sequence = model.connection.quote(model.connection.default_sequence_name(model.table_name, "id"))
        model.connection.select_values("SELECT nextval(#{sequence}) FROM generate_series(1, #{count.to_i})")
      end

      def create_organization
        @organization = Organization.create!(name: NAME, slug: SLUG, template: true, brand_color: "#4f46e5",
                                             time_zone: "America/Chicago", created_at: now - 400.days)
        SlaPolicy::DEFAULTS.each { |priority, minutes| organization.sla_policies.create!(priority: priority, **minutes) }
        @policies = organization.sla_policies.index_by(&:priority)
      end

      # One digest for everyone: a secret nobody keeps, so no template user can sign in.
      def unusable_password_digest
        @unusable_password_digest ||= BCrypt::Password.create(SecureRandom.hex(32))
      end

      def create_people
        @teams = TEAMS.to_h do |name, description|
          [ name, organization.teams.create!(name: name, description: description, created_at: now - 380.days) ]
        end

        staff_rows = STAFF.each_with_index.map do |(name, role, title, _teams, persona), index|
          user_row(name, "#{name.parameterize(separator: '.')}@#{STAFF_DOMAIN}", role, title, persona,
                   User::AVATAR_COLORS[index % User::AVATAR_COLORS.size], now - (370 - (index * 20)).days)
        end
        User.insert_all!(staff_rows)
        @staff = organization.users.index_by(&:name)

        memberships = STAFF.flat_map do |name, _role, _title, teams, _persona|
          teams.map do |team|
            { team_id: @teams.fetch(team).id, user_id: @staff.fetch(name).id, created_at: now - 300.days,
              updated_at: now - 300.days }
          end
        end
        TeamMembership.insert_all!(memberships)
        @team_members = @teams.transform_values { |team| team.members.to_a }

        create_customers
        @personas = organization.users.where.not(demo_persona: nil).index_by(&:demo_persona)
      end

      def user_row(name, email, role, title, persona, color, created_at)
        { organization_id: organization.id, name: name, email: email, role: role, title: title,
          demo_persona: persona, avatar_color: color, password_digest: unusable_password_digest,
          active: true, created_at: created_at, updated_at: created_at }
      end

      def create_customers
        companies = [ [ CUSTOMER_PERSONA[:company], CUSTOMER_PERSONA[:domain] ] ]
        while companies.size < COMPANY_COUNT
          company = Faker::Company.unique.name
          words = company.parameterize.split("-") - %w[and llc inc group]
          domain = "#{words.first(2).join}.example"
          companies << [ company, domain ] unless companies.any? { |_, taken| taken == domain }
        end
        @companies = companies.to_h { |company, domain| [ domain, company ] }

        rows = [ user_row(CUSTOMER_PERSONA[:name], "maria.lopez@#{CUSTOMER_PERSONA[:domain]}", "customer",
                          CUSTOMER_PERSONA[:title], "customer", "#db2777", now - 200.days) ]
        emails = Set[rows.first[:email]]
        while rows.size < CUSTOMER_COUNT
          first = Faker::Name.first_name
          last = Faker::Name.last_name
          _company, domain = companies[rng.rand(companies.size)]
          email = "#{I18n.transliterate("#{first}.#{last}").downcase.gsub(/[^a-z.]/, '')}@#{domain}"
          next unless emails.add?(email)

          rows << user_row("#{first} #{last}", email, "customer", Faker::Job.title,
                           nil, User::AVATAR_COLORS[rng.rand(User::AVATAR_COLORS.size)], now - rng.rand(100..360).days)
        end
        User.insert_all!(rows)
        # Maria is given her tickets on purpose (give_the_customer_persona_tickets).
        @customers = organization.users.where(role: "customer", demo_persona: nil).order(:id).to_a
      end

      def create_taxonomy
        @conversations = content("conversations").fetch("categories")
        @categories = @conversations.each_with_index.to_h do |category, position|
          [ category["name"], organization.categories.create!(name: category["name"], color: category["color"],
                                                              position: position, created_at: now - 380.days) ]
        end
        tag_names = @conversations.flat_map { |category| category["tags"] } + %w[vip enterprise churn-risk bug]
        @tags = tag_names.uniq.to_h { |name| [ name, organization.tags.create!(name: name, created_at: now - 300.days) ] }
      end

      def create_automations
        billing = @categories.fetch("Billing")
        vip_domain = @companies.keys.second
        @rules = {
          billing: organization.automation_rules.create!(
            name: "Route billing questions to the Billing team", trigger: "ticket_created", position: 0,
            conditions: [ { "field" => "category_id", "operator" => "eq", "value" => billing.id } ],
            actions: [ { "type" => "set_team", "value" => @teams.fetch("Billing").id } ]
          ),
          outage: organization.automation_rules.create!(
            name: "Escalate outage reports", trigger: "ticket_created", position: 1,
            conditions: [ { "field" => "subject", "operator" => "contains", "value" => OUTAGE_KEYWORD } ],
            actions: [ { "type" => "set_priority", "value" => "urgent" },
                       { "type" => "set_team", "value" => @teams.fetch("Engineering Escalations").id },
                       { "type" => "add_tag", "value" => "outage" } ]
          ),
          vip: organization.automation_rules.create!(
            name: "VIP accounts go to the Support lead", trigger: "ticket_created", position: 2,
            conditions: [ { "field" => "requester_email", "operator" => "contains", "value" => "@#{vip_domain}" } ],
            actions: [ { "type" => "add_tag", "value" => "vip" }, { "type" => "set_priority", "value" => "high" },
                       { "type" => "set_assignee", "value" => @personas.fetch("lead").id } ]
          )
        }
        @vip_domain = vip_domain
      end

      # -- Tickets ------------------------------------------------------------

      def create_tickets
        plans = Array.new(TICKET_COUNT) { |index| plan_ticket(index) }
        give_the_customer_persona_tickets(plans)
        rate(plans)
        plan_breaches(plans)
        plans.each { |plan| schedule(plan) }
        anchor_newest(plans)
        plans.sort_by! { |plan| plan[:created_at] }
        plans.each.with_index(1) { |plan, offset| plan[:number] = organization.ticket_sequence + offset }
        plans.each { |plan| write_conversation(plan) }

        ticket_ids = next_ids(Ticket, plans.size)
        plans.zip(ticket_ids) { |plan, id| plan[:id] = id }
        Ticket.insert_all!(plans.map { |plan| ticket_row(plan) })
        organization.update_columns(ticket_sequence: plans.last[:number])

        insert_messages(plans)
        insert_taggings(plans)
        TicketEvent.insert_all!(plans.flat_map { |plan| event_rows(plan) })
        Ticket.refresh_search_vectors(ticket_ids)
        @plans = plans
      end

      def plan_ticket(index)
        category = pick(@conversations.to_h { |entry| [ entry, entry["weight"] ] })
        scenario = category["scenarios"][rng.rand(category["scenarios"].size)]
        status = pick(STATUS_WEIGHTS)
        subject = scenario["subjects"][rng.rand(scenario["subjects"].size)]
        requester = @customers[rng.rand(@customers.size)]
        # The automation rules this ticket would have matched on creation.
        rules = { billing: category["name"] == "Billing", outage: subject.downcase.include?(OUTAGE_KEYWORD),
                  vip: requester.email.end_with?("@#{@vip_domain}") }.select { |_rule, matched| matched }.keys
        initial_priority = pick(category["name"] == "Outages & Incidents" ? OUTAGE_PRIORITY_WEIGHTS : PRIORITY_WEIGHTS)
        priority = if rules.include?(:outage) then "urgent"
        elsif rules.include?(:vip) then "high"
        else initial_priority
        end
        # Now and then a lead bumps the priority by hand.
        if priority == initial_priority && priority != "low" && rng.rand < 0.06
          initial_priority = Ticket::PRIORITIES[Ticket::PRIORITIES.index(priority) - 1]
        end
        team = @teams.fetch(rules.include?(:outage) ? "Engineering Escalations" : category["team"])
        rule_tags = { outage: "outage", vip: "vip" }.values_at(*rules).compact
        {
          category: category, scenario: scenario, subject: subject, status: status, requester: requester, team: team,
          rules: rules, priority: priority, initial_priority: initial_priority, channel: pick(CHANNEL_WEIGHTS),
          assignee: assignee_for(status, team, rules.include?(:vip)),
          tags: category["tags"].sample(1 + rng.rand(2), random: rng) + rule_tags,
          csat_comment_roll: rng.rand,
          thread_roll: rng.rand,
          miscategorized: rng.rand < 0.08,
          lead_note: rng.rand < 0.3,
          values: placeholder_values,
          # Times come from their own generator: placing them can take retries,
          # which must not shift the choices for later tickets.
          random: Random.new((SEED * 10_000) + index)
        }
      end

      def assignee_for(status, team, vip)
        return @personas.fetch("lead") if vip # the VIP rule assigns them
        return nil if status == "new" && rng.rand < 0.65

        members = @team_members.fetch(team.name)
        weights = members.to_h { |member| [ member, member == @personas.fetch("agent") ? 3 : (member.lead? ? 0.5 : 1) ] }
        pick(weights)
      end

      def placeholder_values
        {
          "invoice" => "INV-#{rng.rand(20_000..29_999)}",
          "amount" => format("$%<amount>.2f", amount: [ 49, 99, 249, 499, 1188, 2990 ][rng.rand(6)]),
          "plan" => PLANS[rng.rand(PLANS.size)],
          "browser" => BROWSERS[rng.rand(BROWSERS.size)],
          "endpoint" => ENDPOINTS[rng.rand(ENDPOINTS.size)],
          "region" => REGIONS[rng.rand(REGIONS.size)],
          "request_id" => "req_#{rng.bytes(8).unpack1('H*')}",
          "time" => format("%<hour>d:%<minute>02d %<half>s", hour: rng.rand(8..11), minute: rng.rand(60), half: "AM"),
          "incident" => rng.rand(4100..4999).to_s,
          "eng" => rng.rand(1200..1999).to_s,
          "vat" => rng.rand(100_000_000..999_999_999).to_s,
          "address" => "#{rng.rand(1..250)} #{%w[King Market Bridge Harbour][rng.rand(4)]} Street, London"
        }
      end

      # Maria's tickets cover the portal's states: waiting for her rating, open,
      # waiting on her, closed and rated, and brand new.
      def give_the_customer_persona_tickets(plans)
        maria = @personas.fetch("customer")
        %w[solved open pending closed new solved].each_with_index do |status, nth|
          plan = plans.find { |candidate| candidate[:status] == status && candidate[:requester] != maria && candidate[:rules].empty? }
          plan[:requester] = maria
          plan[:unrated] = nth.zero?
        end
      end

      # BREACH_RATE of tickets miss a target. New tickets can only have missed
      # their first response.
      def plan_breaches(plans)
        candidates = plans.reject { |plan| plan[:requester].demo_persona }
        candidates.shuffle(random: rng).first((plans.size * BREACH_RATE).round).each do |plan|
          kind = %i[first_response resolution][rng.rand(2)]
          plan[:breach] = plan[:status] == "new" ? :first_response : kind
        end
      end

      # CSAT_RATE of solved tickets get a rating, spread over CSAT_WEIGHTS.
      def rate(plans)
        solved = plans.select { |plan| %w[solved closed].include?(plan[:status]) && !plan[:unrated] }
        rated = solved.shuffle(random: rng).first((solved.size * CSAT_RATE).round)
        scores = CSAT_WEIGHTS.flat_map { |score, weight| [ score ] * weight }.shuffle(random: rng)
        rated.each_with_index { |plan, index| plan[:csat] = scores[(index * scores.size) / rated.size] }
      end

      # Sets the ticket's times (and SLA targets). Statuses that are still open
      # are placed so their targets have not passed unless a breach was planned.
      def schedule(plan)
        random = plan[:random]
        policy = @policies.fetch(plan[:priority])
        range = AGE_DAYS.fetch(plan[:status])
        age = range.min + ((range.max - range.min) * (random.rand**1.15))
        if plan[:category]["name"] == "Outages & Incidents" && random.rand < 0.7
          incident = INCIDENTS.find { |days| range.cover?(days) }
          age = incident - random.rand(0.0..0.2) if incident
        end

        12.times do
          plan[:created_at] = business_time(now - age.days, random)
          set_targets(plan)
          break if targets_fit?(plan)

          age *= plan[:breach] ? 1.6 : 0.5
          age = age.clamp(0.01, DAYS - 0.5)
        end
        plan_progress(plan, random)
      end

      def set_targets(plan)
        policy = @policies.fetch(plan[:priority])
        %i[first_response resolution].each do |kind|
          plan[:"#{kind}_due_at"] =
            SlaCalculator.add_business_minutes(organization, plan[:created_at], policy.public_send(:"#{kind}_minutes"))
        end
      end

      # SandboxCloner moves every time so that the newest ticket lands
      # NEWEST_TICKET_AGE ago. Making one ticket exactly that old keeps the rest of
      # the history, which runs up to now, out of a sandbox's future.
      def anchor_newest(plans)
        quiet = plans.select { |plan| plan[:status] == "new" && !plan[:breach] && plan[:thread_roll] >= 0.3 }
        newest = quiet.max_by { |plan| plan[:created_at] }
        newest[:created_at] = now - SandboxCloner::NEWEST_TICKET_AGE
        set_targets(newest)
      end

      # `planned`, or, where that has not happened yet, a moment between `from`
      # and a little while ago. Clamping instead would pile history up at "now".
      def by_now(planned, from, random)
        latest = recently(from, random)
        planned <= latest ? planned : from + ((latest - from) * random.rand)
      end

      # Five minutes to three hours ago, but no earlier than `from`.
      def recently(from, random) = [ now - random.rand(5..180).minutes, from ].max

      # Most tickets arrive in working hours on weekdays.
      def business_time(time, random)
        time = time.in_time_zone(organization.time_zone)
        time -= 2.days if time.saturday? && random.rand < 0.7
        time -= 2.days if time.sunday? && random.rand < 0.7
        # A time of day drawn outright, not inherited from `now`: otherwise two builds
        # seconds apart could order tickets, and so number them, differently.
        hours = random.rand < 0.8 ? 8..17 : 0..23
        time = time.change(hour: random.rand(hours), min: random.rand(60), sec: random.rand(60))
        # A time still to come moves back from the start of the hour, not from `now`, for the same reason.
        latest = (now - 20.minutes).beginning_of_hour
        time = latest - random.rand(8.hours.to_i).seconds if time > latest
        time.utc
      end

      def targets_fit?(plan)
        due = %w[new].include?(plan[:status]) ? plan[:first_response_due_at] : plan[:resolution_due_at]
        unresolved = %w[new open pending on_hold].include?(plan[:status])
        case plan[:breach]
        when nil then !unresolved || due > now
        when :first_response then plan[:first_response_due_at] < now - 2.hours
        else plan[:resolution_due_at] < now - 2.hours
        end
      end

      def plan_progress(plan, random)
        created = plan[:created_at]
        return if plan[:status] == "new"

        first_due = plan[:first_response_due_at]
        planned = if plan[:breach] == :first_response then first_due + random.rand(30..480).minutes
        else created + ((first_due - created) * random.rand(0.05..0.7))
        end
        plan[:first_responded_at] = by_now(planned, created, random)
        return unless %w[solved closed].include?(plan[:status])

        resolution_due = plan[:resolution_due_at]
        responded = plan[:first_responded_at]
        planned = if plan[:breach] == :resolution then resolution_due + random.rand(1..30).hours
        else responded + ([ resolution_due - responded, 1.hour ].max * random.rand(0.15..0.9))
        end
        plan[:solved_at] = by_now(planned, responded, random)
        plan_aftermath(plan, random)
      end

      # Closing and rating, both after the resolution (and its thank-you, seconds later).
      def plan_aftermath(plan, random)
        after = plan[:solved_at] + 1.minute
        plan[:status] = "solved" if plan[:status] == "closed" && plan[:solved_at] > now - CLOSE_AFTER
        plan[:closed_at] = by_now(after + random.rand(3.0..5.0).days, after, random) if plan[:status] == "closed"
        plan[:csat_at] = by_now(after + random.rand(1..20).hours, after, random) if plan[:csat]
      end

      # The ticket's replies, authors and times, cut to fit its status.
      def write_conversation(plan)
        scenario = plan[:scenario]
        steps = scenario["thread"].map(&:first)
        steps = cut_thread(plan, steps)
        if plan[:lead_note] && plan[:assignee] == @personas.fetch("agent") && steps.size < MAX_MESSAGES &&
           steps.any? && %w[open pending on_hold].include?(plan[:status])
          steps.insert(1, [ "lead_note", LEAD_NOTE ])
        end

        plan[:messages] = timed(plan, steps).map do |(role, text), at|
          author = message_author(plan, role)
          { role: role, author: author, body: fill(text.strip, plan), internal: role.end_with?("note"), created_at: at }
        end
        # Solved with the resolution reply, to the second.
        plan[:solved_at] = plan[:messages].last[:created_at] if plan[:solved_at]
      end

      def cut_thread(plan, steps)
        case plan[:status]
        when "new"
          plan[:thread_roll] < 0.3 ? [ [ "customer", FOLLOW_UP ] ] : []
        when "open" then prefix_ending(steps, "customer", plan)
        when "pending" then prefix_ending(steps, "agent", plan)
        when "on_hold"
          (prefix_ending(steps, "agent", plan).first(MAX_MESSAGES - 2) + [ [ "agent", ON_HOLD_REPLY ], [ "note", ON_HOLD_NOTE ] ])
        else
          resolution = [ [ "agent", plan[:scenario]["resolution"] ] ]
          thanks = plan[:scenario]["thanks"] && plan[:thread_roll] < 0.5 ? [ [ "customer", plan[:scenario]["thanks"] ] ] : []
          room = MAX_MESSAGES - resolution.size - thanks.size
          length = [ 1 + (plan[:thread_roll] * steps.size).floor, room ].min
          steps.first(length) + thanks + resolution
        end
      end

      # The longest prefix (at most MAX_MESSAGES, sometimes shorter) whose last step is role's.
      def prefix_ending(steps, role, plan)
        ends = steps.each_index.select { |index| steps[index][0] == role && index < MAX_MESSAGES }
        return steps.first(1) if ends.empty?

        steps.first(ends[(plan[:thread_roll] * ends.size).floor] + 1)
      end

      # Spreads the replies from the first response to the end of the conversation.
      def timed(plan, steps)
        return [] if steps.empty?

        random = plan[:random]
        created = plan[:created_at]
        start = plan[:first_responded_at] ||
                (created + ((recently(created, random) - created) * random.rand(0.3..1.0)))
        finish = plan[:solved_at] || (start + ((recently(start, random) - start) * random.rand(0.3..1.0)))
        finish = [ finish, start + 1.minute ].max
        steps.each_with_index.map do |step, index|
          at = index.zero? ? start : start + ((finish - start) * (index.fdiv(steps.size - 1)))
          at = finish if index == steps.size - 1
          [ step, at.change(usec: 0) + index.seconds ]
        end
      end

      def message_author(plan, role)
        case role
        when "customer" then plan[:requester]
        when "lead_note" then @personas.fetch("lead")
        else plan[:assignee] || @team_members.fetch(plan[:team].name).first
        end
      end

      def fill(text, plan)
        requester = plan[:requester]
        values = plan[:values].merge(
          "customer_first" => requester.name.split.first,
          "customer_email" => requester.email,
          "company" => @companies.fetch(requester.email.split("@").last)
        )
        text.gsub(/\{\{(\w+)\}\}/) { values.fetch(::Regexp.last_match(1)) }
      end

      def ticket_row(plan)
        public_messages = plan[:messages].reject { |message| message[:internal] }
        last_activity = [ plan[:created_at], *public_messages.map { |message| message[:created_at] }, plan[:csat_at] ].compact.max
        {
          id: plan[:id], organization_id: organization.id, number: plan[:number],
          subject: fill(plan[:subject], plan), description: fill(plan[:scenario]["description"].strip, plan),
          status: plan[:status], priority: plan[:priority], channel: plan[:channel],
          requester_id: plan[:requester].id, assignee_id: plan[:assignee]&.id, team_id: plan[:team].id,
          category_id: @categories.fetch(plan[:category]["name"]).id, sla_policy_id: @policies.fetch(plan[:priority]).id,
          first_response_due_at: plan[:first_response_due_at], resolution_due_at: plan[:resolution_due_at],
          first_responded_at: plan[:first_responded_at], solved_at: plan[:solved_at], closed_at: plan[:closed_at],
          csat_score: plan[:csat_at] && plan[:csat], csat_comment: plan[:csat_at] && csat_comment(plan),
          messages_count: plan[:messages].size, public_messages_count: public_messages.size,
          last_activity_at: last_activity, created_at: plan[:created_at],
          updated_at: [ last_activity, plan[:closed_at], plan[:solved_at] ].compact.max
        }
      end

      def csat_comment(plan)
        return nil if plan[:csat_comment_roll] > 0.45

        options = CSAT_COMMENTS.fetch(plan[:csat])
        options[(plan[:csat_comment_roll] * 100).floor % options.size]
      end

      def insert_messages(plans)
        messages = plans.flat_map { |plan| plan[:messages] }
        next_ids(TicketMessage, messages.size).zip(messages) { |id, message| message[:id] = id }
        TicketMessage.insert_all!(plans.flat_map do |plan|
          plan[:messages].map do |message|
            { id: message[:id], ticket_id: plan[:id], author_id: message[:author].id, body: message[:body],
              internal: message[:internal], created_at: message[:created_at], updated_at: message[:created_at] }
          end
        end)
      end

      def insert_taggings(plans)
        Tagging.insert_all!(plans.flat_map do |plan|
          plan[:tags].uniq.map do |name|
            { ticket_id: plan[:id], tag_id: @tags.fetch(name).id, created_at: triage_time(plan), updated_at: triage_time(plan) }
          end
        end)
      end

      def triage_time(plan)
        limit = plan[:first_responded_at] || now - 1.minute
        [ plan[:created_at] + 7.minutes, limit ].min
      end

      # -- Events ---------------------------------------------------------------

      def event_rows(plan)
        events = []
        event = lambda do |action, at, actor, data|
          events << { ticket_id: plan[:id], action: action, actor_id: actor&.id, data: data, created_at: at, updated_at: at }
        end
        created = plan[:created_at]
        triage = triage_time(plan)
        lead = team_lead(plan)
        rules = plan[:rules]
        routed = rules.intersect?(%i[billing outage])

        event.call("created", created, plan[:requester], { channel: plan[:channel], priority: plan[:initial_priority] })
        rules.each { |rule| event.call("automation_applied", created, nil, { rule_id: @rules[rule].id, rule_name: @rules[rule].name }) }
        event.call("team_changed", routed ? created : triage, routed ? nil : lead, named_change(nil, plan[:team]))
        if plan[:priority] != plan[:initial_priority]
          by_rule = rules.intersect?(%i[outage vip])
          event.call("priority_changed", by_rule ? created : triage, by_rule ? nil : lead,
                     { from: plan[:initial_priority], to: plan[:priority] })
        end
        if plan[:miscategorized]
          wrong = @categories.values.find { |category| category.name != plan[:category]["name"] }
          event.call("category_changed", triage, lead, named_change(wrong, @categories.fetch(plan[:category]["name"])))
        end
        event.call("tagged", triage, plan[:assignee] || lead, { tags: plan[:tags].uniq })
        if plan[:assignee]
          event.call("assigned", rules.include?(:vip) ? created : triage, rules.include?(:vip) ? nil : lead,
                     named_change(nil, plan[:assignee]))
        end

        status = "new"
        plan[:messages].each do |message|
          event.call(message[:internal] ? "noted" : "commented", message[:created_at], message[:author], { message_id: message[:id] })
          next if message[:internal] || message[:role] != "agent" || status != "new"

          event.call("status_changed", message[:created_at], message[:author], { from: "new", to: "open" })
          status = "open"
        end
        status_events(plan, status, event)
        sla_events(plan, event)
        event.call("csat_submitted", plan[:csat_at], plan[:requester], { score: plan[:csat] }) if plan[:csat_at]
        events
      end

      def status_events(plan, status, event)
        last = plan[:messages].last
        actor = plan[:assignee] || last&.dig(:author)
        case plan[:status]
        when "pending", "on_hold"
          event.call("status_changed", last[:created_at], actor, { from: status, to: plan[:status] })
        when "solved", "closed"
          event.call("status_changed", plan[:solved_at], actor, { from: status, to: "solved" })
          event.call("status_changed", plan[:closed_at], actor, { from: "solved", to: "closed" }) if plan[:closed_at]
        end
      end

      def sla_events(plan, event)
        { "first_response" => [ :first_response_due_at, plan[:first_responded_at] || plan[:solved_at] ],
          "resolution" => [ :resolution_due_at, plan[:solved_at] ] }.each do |kind, (due_key, done)|
          due = plan[due_key]
          next unless due && due < (done || now)

          plan[:breaches] = [ *plan[:breaches], [ kind, due ] ]
          event.call("sla_breached", due, nil, { kind: kind })
        end
      end

      def team_lead(plan)
        plan[:team].name == "Support" ? @personas.fetch("lead") : @staff.fetch("Marcus Reed")
      end

      def named_change(from, to)
        { from: from&.id, to: to&.id, from_name: from&.name, to_name: to&.name }
      end

      # -- Notifications ----------------------------------------------------------

      # What NotifyJob would have sent the personas: Dana's recent assignments,
      # replies, mentions and breaches; the leads' and admin's breaches.
      def create_notifications
        dana = @personas.fetch("agent")
        rows = @plans.flat_map do |plan|
          notices = []
          notices << [ dana, "assigned", plan, triage_time(plan), team_lead(plan), {} ] if plan[:assignee] == dana
          plan[:messages].each do |message|
            if message[:body].include?("@dana.kim") && message[:author] != dana
              notices << [ dana, "mentioned", plan, message[:created_at], message[:author], excerpt(message) ]
            elsif plan[:assignee] == dana && message[:author] != dana
              notices << [ dana, "replied", plan, message[:created_at], message[:author], excerpt(message) ]
            end
          end
          Array(plan[:breaches]).each do |kind, due|
            recipients = [ plan[:assignee], *@staff.values.select(&:lead_or_admin?) ].compact.uniq
            recipients.each { |user| notices << [ user, "sla_breached", plan, due, nil, { "sla" => kind } ] }
          end
          notices
        end

        recent = rows.group_by(&:first).flat_map do |_user, notices|
          notices.sort_by { |notice| notice[3] }.last(18)
        end
        Notification.insert_all!(recent.map do |user, kind, plan, at, actor, data|
          actor_data = actor && { "actor" => { "id" => actor.id, "name" => actor.name } }
          { organization_id: organization.id, user_id: user.id, ticket_id: plan[:id], kind: kind,
            data: (actor_data || {}).merge(data), read_at: at < now - 1.day ? at + 30.minutes : nil,
            created_at: at, updated_at: at }
        end)
      end

      def excerpt(message)
        { "excerpt" => message[:body].truncate(140), "internal" => message[:internal] }
      end

      # -- Knowledge base, canned responses, views --------------------------------

      def create_knowledge_base
        authors = [ @personas.fetch("admin"), @personas.fetch("lead"), @personas.fetch("agent") ]
        content("knowledge_base").fetch("categories").each_with_index do |entry, position|
          category = organization.kb_categories.create!(name: entry["name"], icon: entry["icon"],
                                                        description: entry["description"], position: position)
          entry["articles"].each_with_index do |article, index|
            draft = position == 3 && index == entry["articles"].size - 1
            record = organization.kb_articles.create!(kb_category: category, author: authors[(position + index) % authors.size],
                                                      title: article["title"], body: article["body"],
                                                      status: draft ? "draft" : "published")
            written = now - rng.rand(20..120).days
            record.update_columns(created_at: written, updated_at: written + rng.rand(0..10).days,
                                  published_at: draft ? nil : written + 1.day,
                                  view_count: draft ? 0 : rng.rand(40..900), helpful_count: draft ? 0 : rng.rand(5..80),
                                  not_helpful_count: draft ? 0 : rng.rand(0..9))
          end
        end
      end

      def create_canned_responses
        dana = @personas.fetch("agent")
        CANNED.each_with_index do |(title, body), index|
          personal = [ 1, 4 ].include?(index)
          organization.canned_responses.create!(title: title, body: body, shared: !personal, user: personal ? dana : nil)
        end
      end

      def create_saved_views
        open_statuses = "new,open,pending,on_hold"
        [
          [ "Unassigned", { "assignee_id" => "none", "status" => "new,open" }, "inbox" ],
          [ "Urgent & high priority", { "priority" => "urgent,high", "status" => open_statuses }, "flame" ],
          [ "SLA breached", { "sla" => "breached", "status" => open_statuses }, "alarm-clock" ],
          [ "Billing queue", { "team_id" => @teams.fetch("Billing").id.to_s, "status" => "new,open,pending" }, "credit-card" ],
          [ "Waiting on customer", { "status" => "pending" }, "hourglass" ]
        ].each_with_index do |(name, filters, icon), position|
          organization.saved_views.create!(name: name, filters: filters, icon: icon, shared: true, position: position)
        end
        dana = @personas.fetch("agent")
        organization.saved_views.create!(name: "My open tickets", filters: { "assignee_id" => "me", "status" => "open,pending" },
                                         icon: "user", shared: false, user: dana, position: 10)
        organization.saved_views.create!(name: "My API escalations", icon: "code", shared: false, user: dana, position: 11,
                                         filters: { "assignee_id" => dana.id.to_s,
                                                    "category_id" => @categories.fetch("API & Integrations").id.to_s })
      end

      # -- Attachments ------------------------------------------------------------

      # After the transaction, so uploads never outlive a rolled-back build.
      def attach_files
        FILES.each do |phrase, (filename, content_type)|
          messages = TicketMessage.where(ticket_id: organization.tickets.select(:id))
                                  .where("body LIKE ?", "%#{TicketMessage.sanitize_sql_like(phrase)}%")
                                  .order(:id).limit(PER_FILE)
          messages.each do |message|
            blob = ActiveStorage::Blob.create_and_upload!(io: StringIO.new(file_body(filename, message)),
                                                          filename: filename, content_type: content_type)
            ActiveStorage::Attachment.create!(name: "attachments", record: message, blob: blob)
          end
        end
      end

      def file_body(filename, message)
        case filename
        when "saml-trace.txt"
          "POST https://app.acmecloud.example/sso/saml/acs\n" \
            "SAMLResponse: <samlp:Response Destination=\"https://app.acmecloud.example/sso/saml/acs\">\n" \
            "  <ds:X509Certificate>MIIDqDCCApCgAwIBAgIGAY…(rotated #{(message.created_at - 1.day).to_date})</ds:X509Certificate>\n" \
            "  <saml:Conditions NotOnOrAfter=\"#{message.created_at.iso8601}\"/>\n</samlp:Response>\nResult: signature mismatch\n"
        when "statement.csv"
          "date,description,amount\n#{message.created_at.to_date},Subscription charge,-249.00\n" \
            "#{message.created_at.to_date},Duplicate charge (retry),-249.00\n#{message.created_at.to_date},Refund of duplicate,249.00\n"
        else error_screenshot
        end
      end

      # A small PNG of a browser showing an error page, drawn without an image library.
      def error_screenshot(width = 480, height = 270)
        rows = Array.new(height) do |y|
          pixels = Array.new(width) do |x|
            if y.between?(10, 18) && x.between?(60, 400) then [ 255, 255, 255 ]    # address field
            elsif y < 28 then [ 226, 232, 240 ]                                    # browser bar
            elsif y.between?(100, 170) && x.between?(140, 340) then [ 220, 38, 38 ] # error panel
            else [ 248, 250, 252 ]
            end
          end
          "\0".b + pixels.flatten.pack("C*")
        end
        chunk = ->(type, data) { [ data.bytesize ].pack("N") + type + data + [ Zlib.crc32(type + data) ].pack("N") }
        "\x89PNG\r\n\x1A\n".b + chunk.call("IHDR", [ width, height, 8, 2, 0, 0, 0 ].pack("NNCCCCC")) +
          chunk.call("IDAT", Zlib::Deflate.deflate(rows.join)) + chunk.call("IEND", "")
      end
  end
end
