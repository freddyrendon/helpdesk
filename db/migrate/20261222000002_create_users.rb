class CreateUsers < ActiveRecord::Migration[8.1]
  def change
    enable_extension "citext"

    create_table :users do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.string :name, null: false
      t.citext :email, null: false, index: { unique: true }
      t.string :password_digest, null: false
      t.string :role, null: false, default: "customer"
      t.boolean :active, null: false, default: true
      t.string :avatar_color
      t.string :title

      t.timestamps
    end
  end
end
