class CreateTickets < ActiveRecord::Migration[8.1]
  def change
    create_table :tickets do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.integer :number, null: false
      t.string :subject, null: false
      t.text :description, null: false, default: ""
      t.string :status, null: false, default: "new"
      t.string :priority, null: false, default: "normal"
      t.string :channel, null: false, default: "web"
      # Users and tickets leave together when an organization is purged; NO ACTION
      # (checked at statement end) lets that cascade through.
      t.references :requester, null: false, foreign_key: { to_table: :users }
      t.references :assignee, foreign_key: { to_table: :users, on_delete: :nullify }
      t.references :team, foreign_key: { on_delete: :nullify }
      t.references :category, foreign_key: { on_delete: :nullify }
      # The sla_policies table arrives with the SLA engine, which adds the foreign key.
      t.bigint :sla_policy_id, index: true
      t.datetime :first_response_due_at
      t.datetime :resolution_due_at
      t.datetime :first_responded_at
      t.datetime :solved_at
      t.datetime :closed_at
      t.integer :csat_score
      t.text :csat_comment
      t.integer :messages_count, null: false, default: 0
      t.integer :public_messages_count, null: false, default: 0
      t.datetime :last_activity_at, null: false, default: -> { "CURRENT_TIMESTAMP" }

      t.timestamps
    end
    add_index :tickets, %i[organization_id number], unique: true
    add_index :tickets, %i[organization_id status]
    add_index :tickets, %i[organization_id updated_at]
    add_check_constraint :tickets, "csat_score BETWEEN 1 AND 5", name: "tickets_csat_score_range"

    create_table :taggings do |t|
      t.references :tag, null: false, foreign_key: { on_delete: :cascade }
      t.references :ticket, null: false, foreign_key: { on_delete: :cascade }, index: false

      t.timestamps
    end
    add_index :taggings, %i[ticket_id tag_id], unique: true
  end
end
