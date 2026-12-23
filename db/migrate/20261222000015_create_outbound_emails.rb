class CreateOutboundEmails < ActiveRecord::Migration[8.1]
  def change
    create_table :outbound_emails do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.string :to, null: false
      t.string :subject, null: false, default: ""
      t.text :html_body
      t.text :text_body
      t.string :mailer_action

      t.datetime :created_at, null: false
    end
    add_index :outbound_emails, %i[organization_id created_at]
  end
end
