json.article do
  json.partial! "api/v1/kb_articles/article", article: @article
  json.body @article.body
end
