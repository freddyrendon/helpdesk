class CreateSavedViewsAndCannedResponses < ActiveRecord::Migration[8.1]
  def change
    # user_id is the owner of a personal record and null on a shared one.
    create_table :saved_views do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.references :user, foreign_key: { on_delete: :cascade }
      t.string :name, null: false
      t.jsonb :filters, null: false, default: {}
      t.boolean :shared, null: false, default: false
      t.integer :position, null: false, default: 0
      t.string :icon

      t.timestamps
    end

    create_table :canned_responses do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.references :user, foreign_key: { on_delete: :cascade }
      t.string :title, null: false
      t.text :body, null: false
      t.boolean :shared, null: false, default: false

      t.timestamps
    end
  end
end
