# Rails zone names saved before Organization normalized them become the IANA
# identifiers the browser's Intl understands. Unknown names are left alone.
class NormalizeOrganizationTimeZones < ActiveRecord::Migration[8.1]
  def up
    select_values("SELECT DISTINCT time_zone FROM organizations").each do |name|
      identifier = ActiveSupport::TimeZone[name]&.tzinfo&.identifier
      next if identifier.nil? || identifier == name

      execute("UPDATE organizations SET time_zone = #{quote(identifier)} WHERE time_zone = #{quote(name)}")
    end
  end

  # The IANA names were always valid, so there is nothing to undo.
  def down
  end
end
