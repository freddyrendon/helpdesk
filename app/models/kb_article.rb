# A help center article. The body is Markdown, stored and served as written;
# clients render (and sanitize) it.
class KbArticle < ApplicationRecord
  include TenantScoped
  include Sluggable
  include PgSearch::Model

  STATUSES = %w[draft published].freeze
  EXCERPT_LENGTH = 200

  belongs_to :kb_category, optional: true
  belongs_to :author, class_name: "User", optional: true
  has_many :votes, class_name: "ArticleVote", dependent: :delete_all

  enum :status, STATUSES.index_by(&:itself), default: "draft", validate: true, prefix: true

  pg_search_scope :search,
                  against: { title: "A", body: "B" },
                  using: { tsearch: { prefix: true, dictionary: "english" } }
  # For subjects as they are typed: any word may match, best matches first.
  pg_search_scope :search_any_word,
                  against: { title: "A", body: "B" },
                  using: { tsearch: { prefix: true, any_word: true, dictionary: "english" } }

  normalizes :body, with: ->(body) { body.to_s }, apply_to_nil: true

  before_save :stamp_published_at, if: :will_save_change_to_status?

  validates :title, presence: true, length: { maximum: 200 }
  validates :body, length: { maximum: 100_000 }
  validates :body, presence: true, if: :status_published?

  def self.reserved_slugs = %w[suggest]

  # Words under three letters ("a", "my", "to") would match nearly everything.
  def self.suggest(query, limit: 5)
    words = query.to_s.first(200).scan(/[[:alnum:]]+/).select { |word| word.length >= 3 }.first(10)
    words.empty? ? none : search_any_word(words.join(" ")).limit(limit)
  end

  # One vote per voter; voting again the other way moves it. The row lock keeps
  # concurrent votes and the counters in step.
  def record_vote!(voter_key, helpful)
    with_lock do
      vote = votes.find_or_initialize_by(voter_key: voter_key)
      next if vote.persisted? && vote.helpful == helpful

      changes = { counter_for(helpful) => 1 }
      changes[counter_for(!helpful)] = -1 if vote.persisted?
      vote.update!(helpful: helpful)
      # Counters only: votes and views do not count as edits (updated_at).
      self.class.update_counters(id, changes)
    end
    reload
  end

  def record_view!
    self.class.update_counters(id, view_count: 1)
    self.view_count += 1
    clear_attribute_change(:view_count)
  end

  def excerpt
    body.truncate(EXCERPT_LENGTH, separator: " ")
  end

  private
    def slug_source = :title

    def counter_for(helpful)
      helpful ? :helpful_count : :not_helpful_count
    end

    def stamp_published_at
      self.published_at = status_published? ? Time.current : nil
    end
end
