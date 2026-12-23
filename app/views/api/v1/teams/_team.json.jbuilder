json.extract! team, :id, :name, :description
json.members team.members.sort_by(&:name) do |member|
  json.extract! member, :id, :name, :avatar_color
end
