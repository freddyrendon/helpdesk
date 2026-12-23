json.articles @articles do |article|
  json.extract! article, :title, :slug, :excerpt, :published_at
  json.category article.kb_category ? article.kb_category.slice(:name, :slug) : nil
end
