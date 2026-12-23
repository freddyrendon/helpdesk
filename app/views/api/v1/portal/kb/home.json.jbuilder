json.organization { json.extract! @organization, :name, :slug, :brand_color }
json.categories @categories do |category|
  json.partial! "api/v1/kb_categories/category", category: category
  json.article_count @article_counts.fetch(category.id, 0)
end
