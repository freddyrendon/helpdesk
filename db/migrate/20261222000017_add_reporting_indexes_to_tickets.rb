class AddReportingIndexesToTickets < ActiveRecord::Migration[8.1]
  def change
    add_index :tickets, %i[organization_id created_at]
    add_index :tickets, %i[organization_id solved_at]
  end
end
