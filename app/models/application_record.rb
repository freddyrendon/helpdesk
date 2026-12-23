class ApplicationRecord < ActiveRecord::Base
  # The most characters of free text one field takes (descriptions, replies).
  TEXT_LIMIT = 20_000
  primary_abstract_class
end
