json.articles @articles do |article|
  json.extract! article, :title, :slug
end
