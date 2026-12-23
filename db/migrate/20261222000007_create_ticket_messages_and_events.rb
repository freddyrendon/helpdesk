class CreateTicketMessagesAndEvents < ActiveRecord::Migration[8.1]
  def change
    create_table :ticket_messages do |t|
      t.references :ticket, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.references :author, null: false, foreign_key: { to_table: :users }
      t.text :body, null: false
      t.boolean :internal, null: false, default: false
      t.boolean :ai_generated, null: false, default: false

      t.timestamps
    end
    add_index :ticket_messages, %i[ticket_id created_at]

    create_table :ticket_events do |t|
      t.references :ticket, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.references :actor, foreign_key: { to_table: :users, on_delete: :nullify }
      t.string :action, null: false
      t.jsonb :data, null: false, default: {}

      t.timestamps
    end
    add_index :ticket_events, %i[ticket_id created_at]
    add_index :ticket_events, :action
  end
end
