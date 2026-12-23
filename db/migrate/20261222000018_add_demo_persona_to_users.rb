# Marks the users a demo visitor signs in as ("admin", "lead", "agent",
# "customer"), so the role switcher finds them whatever they were renamed to.
class AddDemoPersonaToUsers < ActiveRecord::Migration[8.1]
  def change
    add_column :users, :demo_persona, :string
    add_index :users, [ :organization_id, :demo_persona ], unique: true, where: "demo_persona IS NOT NULL"
  end
end
