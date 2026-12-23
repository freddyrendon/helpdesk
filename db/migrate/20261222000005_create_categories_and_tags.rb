class CreateCategoriesAndTags < ActiveRecord::Migration[8.1]
  def change
    create_table :categories do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.string :name, null: false
      t.string :color, null: false, default: "#64748b"
      t.integer :position, null: false, default: 0

      t.timestamps
    end
    add_index :categories, "organization_id, lower(name)", unique: true,
                                                           name: "index_categories_on_organization_id_and_lower_name"

    # Tag names are stored normalized (lowercase), so a plain unique index suffices.
    create_table :tags do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.string :name, null: false

      t.timestamps
    end
    add_index :tags, %i[organization_id name], unique: true
  end
end
