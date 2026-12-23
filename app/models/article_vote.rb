# One visitor's "was this helpful?" answer; see KbArticle#record_vote!.
class ArticleVote < ApplicationRecord
  belongs_to :kb_article

  validates :voter_key, presence: true
  validates :helpful, inclusion: { in: [ true, false ] }
end
