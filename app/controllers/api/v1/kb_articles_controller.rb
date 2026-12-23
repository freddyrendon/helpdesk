module Api
  module V1
    # Staff authoring. Customers and visitors read through Portal::KbController.
    class KbArticlesController < BaseController
      before_action :set_article, only: %i[show update destroy]

      def index
        authorize KbArticle
        articles = policy_scope(Current.organization.kb_articles).includes(:kb_category, :author)
        articles = articles.where(status: params[:status].to_s) if params[:status].present?
        articles = articles.where(kb_category_id: params[:kb_category_id].to_s) if params[:kb_category_id].present?
        @articles = params[:q].present? ? articles.search(params[:q].to_s.first(200)) : articles.order(updated_at: :desc, id: :desc)
      end

      def show
      end

      def create
        @article = Current.organization.kb_articles.new(author: Current.user)
        authorize @article
        save_article
        render :show, status: :created
      end

      def update
        save_article
        render :show
      end

      def destroy
        @article.destroy!
        head :no_content
      end

      private
        def set_article
          @article = Current.organization.kb_articles.find(params[:id])
          authorize @article
        end

        # Publishing, unpublishing and choosing a slug need more than drafting does.
        def save_article
          @article.assign_attributes(article_params)
          publication_changes = @article.status_changed? &&
                                [ @article.status, @article.status_was ].include?("published")
          slug_chosen = @article.slug_changed? && @article.slug.present?
          authorize @article, :publish? if publication_changes || slug_chosen
          @article.save!
        end

        def article_params
          attributes = permitted(:title, :body, :status, :slug, :kb_category_id).to_h
          # Another organization's category is a 404.
          if attributes["kb_category_id"].present?
            Current.organization.kb_categories.find(attributes["kb_category_id"])
          end
          attributes
        end
    end
  end
end
