json.article do
  json.extract! @article, :title, :slug, :body, :published_at, :updated_at, :view_count, :helpful_count,
                :not_helpful_count
  json.category @article.kb_category ? @article.kb_category.slice(:name, :slug) : nil
end
