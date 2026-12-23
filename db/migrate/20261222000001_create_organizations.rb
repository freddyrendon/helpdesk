class CreateOrganizations < ActiveRecord::Migration[8.1]
  def change
    create_table :organizations do |t|
      t.string :name, null: false
      t.string :slug, null: false, index: { unique: true }
      t.string :time_zone, null: false, default: "America/Chicago"
      t.jsonb :business_hours, null: false,
              default: %w[mon tue wed thu fri].index_with { [ "09:00", "17:00" ] }
      t.boolean :sandbox, null: false, default: false
      t.boolean :template, null: false, default: false
      t.datetime :last_active_at
      t.string :brand_color
      # Last ticket number handed out; the first ticket is 1001.
      t.integer :ticket_sequence, null: false, default: 1000

      t.timestamps
    end
  end
end
