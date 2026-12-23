class CreateTeams < ActiveRecord::Migration[8.1]
  def change
    create_table :teams do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.string :name, null: false
      t.string :description

      t.timestamps
    end
    add_index :teams, "organization_id, lower(name)", unique: true, name: "index_teams_on_organization_id_and_lower_name"

    create_table :team_memberships do |t|
      t.references :team, null: false, foreign_key: { on_delete: :cascade }
      t.references :user, null: false, foreign_key: { on_delete: :cascade }

      t.timestamps
    end
    add_index :team_memberships, %i[team_id user_id], unique: true
  end
end
