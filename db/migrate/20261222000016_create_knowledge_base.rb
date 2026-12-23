class CreateKnowledgeBase < ActiveRecord::Migration[8.1]
  def change
    create_table :kb_categories do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.string :name, null: false
      t.string :slug, null: false
      t.string :description
      t.integer :position, null: false, default: 0
      t.string :icon

      t.timestamps
    end
    add_index :kb_categories, %i[organization_id slug], unique: true

    create_table :kb_articles do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.references :kb_category, foreign_key: { on_delete: :nullify }
      t.references :author, foreign_key: { to_table: :users, on_delete: :nullify }
      t.string :title, null: false
      t.string :slug, null: false
      t.text :body, null: false, default: ""
      t.string :status, null: false, default: "draft"
      t.datetime :published_at
      t.integer :helpful_count, null: false, default: 0
      t.integer :not_helpful_count, null: false, default: 0
      t.integer :view_count, null: false, default: 0

      t.timestamps
    end
    add_index :kb_articles, %i[organization_id slug], unique: true

    create_table :article_votes do |t|
      t.references :kb_article, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.string :voter_key, null: false
      t.boolean :helpful, null: false

      t.timestamps
    end
    add_index :article_votes, %i[kb_article_id voter_key], unique: true
  end
end
