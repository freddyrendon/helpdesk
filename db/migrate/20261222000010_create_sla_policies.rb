class CreateSlaPolicies < ActiveRecord::Migration[8.1]
  def change
    create_table :sla_policies do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.string :priority, null: false
      t.integer :first_response_minutes, null: false
      t.integer :resolution_minutes, null: false

      t.timestamps
    end
    add_index :sla_policies, %i[organization_id priority], unique: true
    add_check_constraint :sla_policies, "first_response_minutes > 0 AND resolution_minutes > 0",
                         name: "sla_policies_minutes_positive"

    add_foreign_key :tickets, :sla_policies, on_delete: :nullify

    # The breach job records each ticket's breach of each kind once; this makes that
    # hold even if two runs overlap.
    add_index :ticket_events, "ticket_id, (data->>'kind')", unique: true, where: "action = 'sla_breached'",
                                                           name: "index_ticket_events_on_sla_breach"
  end
end
