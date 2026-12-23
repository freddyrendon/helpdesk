json.extract! article, :id, :title, :slug, :status, :excerpt, :published_at, :view_count, :helpful_count,
              :not_helpful_count, :created_at, :updated_at
json.category article.kb_category ? article.kb_category.slice(:id, :name, :slug) : nil
json.author article.author ? article.author.slice(:id, :name, :avatar_color) : nil
