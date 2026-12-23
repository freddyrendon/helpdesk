class CreateNotifications < ActiveRecord::Migration[8.1]
  def change
    create_table :notifications do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.references :user, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.references :ticket, null: false, foreign_key: { on_delete: :cascade }
      t.string :kind, null: false
      t.datetime :read_at
      t.jsonb :data, null: false, default: {}

      t.timestamps
    end
    add_index :notifications, %i[user_id read_at created_at]
  end
end
