module Api
  module V1
    module Portal
      # The public help center. Nobody signs in, so there is no user to
      # authorize: every query starts from the organization named by the slug
      # and reads published articles only.
      class KbController < BaseController
        VOTER_COOKIE = :kb_voter
        MIN_SUGGEST_LENGTH = 3

        allow_unauthenticated_access
        skip_after_action :verify_authorized
        skip_after_action :verify_policy_scoped

        # A voter is only a cookie, so clearing it is throttled by address.
        rate_limit to: 30, within: 3.minutes, only: :vote,
                   with: -> { render_error "rate_limited", :too_many_requests }

        before_action :set_organization
        before_action :set_article, only: %i[show vote]

        def home
          @categories = @organization.kb_categories.ordered
          @article_counts = published.group(:kb_category_id).count
        end

        def index
          articles = published.includes(:kb_category)
          query = params[:q].to_s.first(200)
          @articles = query.present? ? articles.search(query) : articles.order(:title, :id)
        end

        def suggest
          query = params[:q].to_s.strip
          @articles = query.length < MIN_SUGGEST_LENGTH ? [] : published.suggest(query)
        end

        def show
          @article.record_view!
        end

        def vote
          helpful = params[:helpful].to_s
          unless %w[true false].include?(helpful)
            return render json: { errors: [ "Helpful must be true or false" ] }, status: :unprocessable_content
          end

          @helpful = helpful == "true"
          @article.record_vote!(voter_key, @helpful)
        end

        private
          def set_organization
            @organization = portal_organization
          end

          def published
            @organization.kb_articles.status_published
          end

          def set_article
            @article = published.find_by!(slug: params[:article_slug])
          end

          # A signed cookie naming this browser, set on its first vote.
          def voter_key
            cookies.signed[VOTER_COOKIE].presence || SecureRandom.uuid.tap do |key|
              cookies.signed.permanent[VOTER_COOKIE] =
                { value: key, httponly: true, same_site: :lax, secure: Rails.env.production? }
            end
          end
      end
    end
  end
end
