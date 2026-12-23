module Api
  module V1
    class KbCategoriesController < BaseController
      before_action :set_category, only: %i[update destroy]

      def index
        authorize KbCategory
        @categories = policy_scope(Current.organization.kb_categories).ordered
      end

      def create
        @category = Current.organization.kb_categories.new(category_params)
        authorize @category
        @category.save!
        render :show, status: :created
      end

      def update
        @category.update!(category_params)
        render :show
      end

      def destroy
        @category.destroy!
        head :no_content
      end

      private
        def set_category
          @category = Current.organization.kb_categories.find(params[:id])
          authorize @category
        end

        def category_params
          permitted(:name, :slug, :description, :position, :icon)
        end
    end
  end
end
