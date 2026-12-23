module Api
  module V1
    class CategoriesController < BaseController
      before_action :set_category, only: %i[update destroy]

      def index
        authorize Category
        @categories = policy_scope(Current.organization.categories)
      end

      def create
        @category = Current.organization.categories.new(category_params)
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
          @category = Current.organization.categories.find(params[:id])
          authorize @category
        end

        def category_params
          permitted(:name, :color, :position)
        end
    end
  end
end
