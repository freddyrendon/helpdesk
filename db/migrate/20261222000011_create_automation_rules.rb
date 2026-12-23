class CreateAutomationRules < ActiveRecord::Migration[8.1]
  def change
    create_table :automation_rules do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.string :name, null: false
      t.boolean :active, null: false, default: true
      t.string :trigger, null: false
      t.jsonb :conditions, null: false, default: []
      t.jsonb :actions, null: false, default: []
      t.integer :position, null: false, default: 0

      t.timestamps
    end
    add_index :automation_rules, %i[organization_id position]
  end
end
