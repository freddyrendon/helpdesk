# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[8.1].define(version: 2026_12_22_000019) do
  # These are extensions that must be enabled in order to support this database
  enable_extension "citext"
  enable_extension "pg_catalog.plpgsql"

  create_table "active_storage_attachments", force: :cascade do |t|
    t.string "name", null: false
    t.string "record_type", null: false
    t.bigint "record_id", null: false
    t.bigint "blob_id", null: false
    t.datetime "created_at", null: false
    t.index ["blob_id"], name: "index_active_storage_attachments_on_blob_id"
    t.index ["record_type", "record_id", "name", "blob_id"], name: "index_active_storage_attachments_uniqueness", unique: true
  end

  create_table "active_storage_blobs", force: :cascade do |t|
    t.string "key", null: false
    t.string "filename", null: false
    t.string "content_type"
    t.text "metadata"
    t.string "service_name", null: false
    t.bigint "byte_size", null: false
    t.string "checksum"
    t.datetime "created_at", null: false
    t.index ["key"], name: "index_active_storage_blobs_on_key", unique: true
  end

  create_table "active_storage_db_files", force: :cascade do |t|
    t.string "ref", null: false
    t.binary "data", null: false
    t.datetime "created_at", null: false
    t.index ["ref"], name: "index_active_storage_db_files_on_ref", unique: true
  end

  create_table "active_storage_variant_records", force: :cascade do |t|
    t.bigint "blob_id", null: false
    t.string "variation_digest", null: false
    t.index ["blob_id", "variation_digest"], name: "index_active_storage_variant_records_uniqueness", unique: true
  end

  create_table "article_votes", force: :cascade do |t|
    t.bigint "kb_article_id", null: false
    t.string "voter_key", null: false
    t.boolean "helpful", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["kb_article_id", "voter_key"], name: "index_article_votes_on_kb_article_id_and_voter_key", unique: true
  end

  create_table "automation_rules", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.string "name", null: false
    t.boolean "active", default: true, null: false
    t.string "trigger", null: false
    t.jsonb "conditions", default: [], null: false
    t.jsonb "actions", default: [], null: false
    t.integer "position", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["organization_id", "position"], name: "index_automation_rules_on_organization_id_and_position"
  end

  create_table "canned_responses", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.bigint "user_id"
    t.string "title", null: false
    t.text "body", null: false
    t.boolean "shared", default: false, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["organization_id"], name: "index_canned_responses_on_organization_id"
    t.index ["user_id"], name: "index_canned_responses_on_user_id"
  end

  create_table "categories", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.string "name", null: false
    t.string "color", default: "#64748b", null: false
    t.integer "position", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "organization_id, lower((name)::text)", name: "index_categories_on_organization_id_and_lower_name", unique: true
    t.index ["organization_id"], name: "index_categories_on_organization_id"
  end

  create_table "kb_articles", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.bigint "kb_category_id"
    t.bigint "author_id"
    t.string "title", null: false
    t.string "slug", null: false
    t.text "body", default: "", null: false
    t.string "status", default: "draft", null: false
    t.datetime "published_at"
    t.integer "helpful_count", default: 0, null: false
    t.integer "not_helpful_count", default: 0, null: false
    t.integer "view_count", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["author_id"], name: "index_kb_articles_on_author_id"
    t.index ["kb_category_id"], name: "index_kb_articles_on_kb_category_id"
    t.index ["organization_id", "slug"], name: "index_kb_articles_on_organization_id_and_slug", unique: true
  end

  create_table "kb_categories", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.string "name", null: false
    t.string "slug", null: false
    t.string "description"
    t.integer "position", default: 0, null: false
    t.string "icon"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["organization_id", "slug"], name: "index_kb_categories_on_organization_id_and_slug", unique: true
  end

  create_table "notifications", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.bigint "user_id", null: false
    t.bigint "ticket_id", null: false
    t.string "kind", null: false
    t.datetime "read_at"
    t.jsonb "data", default: {}, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["organization_id"], name: "index_notifications_on_organization_id"
    t.index ["ticket_id"], name: "index_notifications_on_ticket_id"
    t.index ["user_id", "read_at", "created_at"], name: "index_notifications_on_user_id_and_read_at_and_created_at"
  end

  create_table "organizations", force: :cascade do |t|
    t.string "name", null: false
    t.string "slug", null: false
    t.string "time_zone", default: "America/Chicago", null: false
    t.jsonb "business_hours", default: {"fri" => ["09:00", "17:00"], "mon" => ["09:00", "17:00"], "thu" => ["09:00", "17:00"], "tue" => ["09:00", "17:00"], "wed" => ["09:00", "17:00"]}, null: false
    t.boolean "sandbox", default: false, null: false
    t.boolean "template", default: false, null: false
    t.datetime "last_active_at"
    t.string "brand_color"
    t.integer "ticket_sequence", default: 1000, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["slug"], name: "index_organizations_on_slug", unique: true
  end

  create_table "outbound_emails", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.string "to", null: false
    t.string "subject", default: "", null: false
    t.text "html_body"
    t.text "text_body"
    t.string "mailer_action"
    t.datetime "created_at", null: false
    t.index ["organization_id", "created_at"], name: "index_outbound_emails_on_organization_id_and_created_at"
  end

  create_table "saved_views", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.bigint "user_id"
    t.string "name", null: false
    t.jsonb "filters", default: {}, null: false
    t.boolean "shared", default: false, null: false
    t.integer "position", default: 0, null: false
    t.string "icon"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["organization_id"], name: "index_saved_views_on_organization_id"
    t.index ["user_id"], name: "index_saved_views_on_user_id"
  end

  create_table "sessions", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "ip_address"
    t.string "user_agent"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["user_id"], name: "index_sessions_on_user_id"
  end

  create_table "sla_policies", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.string "priority", null: false
    t.integer "first_response_minutes", null: false
    t.integer "resolution_minutes", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["organization_id", "priority"], name: "index_sla_policies_on_organization_id_and_priority", unique: true
    t.check_constraint "first_response_minutes > 0 AND resolution_minutes > 0", name: "sla_policies_minutes_positive"
  end

  create_table "taggings", force: :cascade do |t|
    t.bigint "tag_id", null: false
    t.bigint "ticket_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["tag_id"], name: "index_taggings_on_tag_id"
    t.index ["ticket_id", "tag_id"], name: "index_taggings_on_ticket_id_and_tag_id", unique: true
  end

  create_table "tags", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.string "name", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["organization_id", "name"], name: "index_tags_on_organization_id_and_name", unique: true
    t.index ["organization_id"], name: "index_tags_on_organization_id"
  end

  create_table "team_memberships", force: :cascade do |t|
    t.bigint "team_id", null: false
    t.bigint "user_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["team_id", "user_id"], name: "index_team_memberships_on_team_id_and_user_id", unique: true
    t.index ["team_id"], name: "index_team_memberships_on_team_id"
    t.index ["user_id"], name: "index_team_memberships_on_user_id"
  end

  create_table "teams", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.string "name", null: false
    t.string "description"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "organization_id, lower((name)::text)", name: "index_teams_on_organization_id_and_lower_name", unique: true
    t.index ["organization_id"], name: "index_teams_on_organization_id"
  end

  create_table "ticket_events", force: :cascade do |t|
    t.bigint "ticket_id", null: false
    t.bigint "actor_id"
    t.string "action", null: false
    t.jsonb "data", default: {}, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "ticket_id, ((data ->> 'kind'::text))", name: "index_ticket_events_on_sla_breach", unique: true, where: "((action)::text = 'sla_breached'::text)"
    t.index ["action"], name: "index_ticket_events_on_action"
    t.index ["actor_id"], name: "index_ticket_events_on_actor_id"
    t.index ["ticket_id", "created_at"], name: "index_ticket_events_on_ticket_id_and_created_at"
  end

  create_table "ticket_messages", force: :cascade do |t|
    t.bigint "ticket_id", null: false
    t.bigint "author_id", null: false
    t.text "body", null: false
    t.boolean "internal", default: false, null: false
    t.boolean "ai_generated", default: false, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["author_id"], name: "index_ticket_messages_on_author_id"
    t.index ["ticket_id", "created_at"], name: "index_ticket_messages_on_ticket_id_and_created_at"
  end

  create_table "tickets", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.integer "number", null: false
    t.string "subject", null: false
    t.text "description", default: "", null: false
    t.string "status", default: "new", null: false
    t.string "priority", default: "normal", null: false
    t.string "channel", default: "web", null: false
    t.bigint "requester_id", null: false
    t.bigint "assignee_id"
    t.bigint "team_id"
    t.bigint "category_id"
    t.bigint "sla_policy_id"
    t.datetime "first_response_due_at"
    t.datetime "resolution_due_at"
    t.datetime "first_responded_at"
    t.datetime "solved_at"
    t.datetime "closed_at"
    t.integer "csat_score"
    t.text "csat_comment"
    t.integer "messages_count", default: 0, null: false
    t.integer "public_messages_count", default: 0, null: false
    t.datetime "last_activity_at", default: -> { "CURRENT_TIMESTAMP" }, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.tsvector "search_vector", default: "", null: false
    t.tsvector "public_search_vector", default: "", null: false
    t.index ["assignee_id"], name: "index_tickets_on_assignee_id"
    t.index ["category_id"], name: "index_tickets_on_category_id"
    t.index ["organization_id", "created_at"], name: "index_tickets_on_organization_id_and_created_at"
    t.index ["organization_id", "number"], name: "index_tickets_on_organization_id_and_number", unique: true
    t.index ["organization_id", "solved_at"], name: "index_tickets_on_organization_id_and_solved_at"
    t.index ["organization_id", "status"], name: "index_tickets_on_organization_id_and_status"
    t.index ["organization_id", "updated_at"], name: "index_tickets_on_organization_id_and_updated_at"
    t.index ["public_search_vector"], name: "index_tickets_on_public_search_vector", using: :gin
    t.index ["requester_id"], name: "index_tickets_on_requester_id"
    t.index ["search_vector"], name: "index_tickets_on_search_vector", using: :gin
    t.index ["sla_policy_id"], name: "index_tickets_on_sla_policy_id"
    t.index ["team_id"], name: "index_tickets_on_team_id"
    t.check_constraint "csat_score >= 1 AND csat_score <= 5", name: "tickets_csat_score_range"
  end

  create_table "users", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.string "name", null: false
    t.citext "email", null: false
    t.string "password_digest", null: false
    t.string "role", default: "customer", null: false
    t.boolean "active", default: true, null: false
    t.string "avatar_color"
    t.string "title"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "demo_persona"
    t.datetime "invited_at"
    t.datetime "invitation_accepted_at"
    t.index ["email"], name: "index_users_on_email", unique: true
    t.index ["organization_id", "demo_persona"], name: "index_users_on_organization_id_and_demo_persona", unique: true, where: "(demo_persona IS NOT NULL)"
    t.index ["organization_id"], name: "index_users_on_organization_id"
  end

  add_foreign_key "active_storage_attachments", "active_storage_blobs", column: "blob_id"
  add_foreign_key "active_storage_variant_records", "active_storage_blobs", column: "blob_id"
  add_foreign_key "article_votes", "kb_articles", on_delete: :cascade
  add_foreign_key "automation_rules", "organizations", on_delete: :cascade
  add_foreign_key "canned_responses", "organizations", on_delete: :cascade
  add_foreign_key "canned_responses", "users", on_delete: :cascade
  add_foreign_key "categories", "organizations", on_delete: :cascade
  add_foreign_key "kb_articles", "kb_categories", on_delete: :nullify
  add_foreign_key "kb_articles", "organizations", on_delete: :cascade
  add_foreign_key "kb_articles", "users", column: "author_id", on_delete: :nullify
  add_foreign_key "kb_categories", "organizations", on_delete: :cascade
  add_foreign_key "notifications", "organizations", on_delete: :cascade
  add_foreign_key "notifications", "tickets", on_delete: :cascade
  add_foreign_key "notifications", "users", on_delete: :cascade
  add_foreign_key "outbound_emails", "organizations", on_delete: :cascade
  add_foreign_key "saved_views", "organizations", on_delete: :cascade
  add_foreign_key "saved_views", "users", on_delete: :cascade
  add_foreign_key "sessions", "users", on_delete: :cascade
  add_foreign_key "sla_policies", "organizations", on_delete: :cascade
  add_foreign_key "taggings", "tags", on_delete: :cascade
  add_foreign_key "taggings", "tickets", on_delete: :cascade
  add_foreign_key "tags", "organizations", on_delete: :cascade
  add_foreign_key "team_memberships", "teams", on_delete: :cascade
  add_foreign_key "team_memberships", "users", on_delete: :cascade
  add_foreign_key "teams", "organizations", on_delete: :cascade
  add_foreign_key "ticket_events", "tickets", on_delete: :cascade
  add_foreign_key "ticket_events", "users", column: "actor_id", on_delete: :nullify
  add_foreign_key "ticket_messages", "tickets", on_delete: :cascade
  add_foreign_key "ticket_messages", "users", column: "author_id"
  add_foreign_key "tickets", "categories", on_delete: :nullify
  add_foreign_key "tickets", "organizations", on_delete: :cascade
  add_foreign_key "tickets", "sla_policies", on_delete: :nullify
  add_foreign_key "tickets", "teams", on_delete: :nullify
  add_foreign_key "tickets", "users", column: "assignee_id", on_delete: :nullify
  add_foreign_key "tickets", "users", column: "requester_id"
  add_foreign_key "users", "organizations", on_delete: :cascade
end
