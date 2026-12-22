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

ActiveRecord::Schema[8.1].define(version: 2026_12_22_000003) do
  # These are extensions that must be enabled in order to support this database
  enable_extension "citext"
  enable_extension "pg_catalog.plpgsql"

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

  create_table "sessions", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "ip_address"
    t.string "user_agent"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["user_id"], name: "index_sessions_on_user_id"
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
    t.index ["email"], name: "index_users_on_email", unique: true
    t.index ["organization_id"], name: "index_users_on_organization_id"
  end

  add_foreign_key "sessions", "users", on_delete: :cascade
  add_foreign_key "users", "organizations", on_delete: :cascade
end
