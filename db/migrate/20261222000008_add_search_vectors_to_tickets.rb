# Stored, per-ticket search documents, so a search reads only the organization's
# ticket rows through a GIN index instead of aggregating every message on the fly.
# search_vector covers everything staff can see; public_search_vector leaves out
# internal notes and is what customers search.
class AddSearchVectorsToTickets < ActiveRecord::Migration[8.1]
  def up
    add_column :tickets, :search_vector, :tsvector, null: false, default: ""
    add_column :tickets, :public_search_vector, :tsvector, null: false, default: ""
    add_index :tickets, :search_vector, using: :gin
    add_index :tickets, :public_search_vector, using: :gin

    execute <<~SQL
      UPDATE tickets SET
        search_vector = setweight(to_tsvector('english', subject), 'A')
          || setweight(to_tsvector('english', description), 'B')
          || setweight(to_tsvector('english', users.name || ' ' || users.email), 'B')
          || setweight(to_tsvector('english', COALESCE((SELECT string_agg(body, ' ') FROM ticket_messages
                                                        WHERE ticket_id = tickets.id), '')), 'C'),
        public_search_vector = setweight(to_tsvector('english', subject), 'A')
          || setweight(to_tsvector('english', description), 'B')
          || setweight(to_tsvector('english', COALESCE((SELECT string_agg(body, ' ') FROM ticket_messages
                                                        WHERE ticket_id = tickets.id AND NOT internal), '')), 'C')
      FROM users WHERE users.id = tickets.requester_id
    SQL
  end

  def down
    remove_column :tickets, :public_search_vector
    remove_column :tickets, :search_vector
  end
end
