module Api
  module V1
    class TagsController < BaseController
      before_action :set_tag, only: %i[update destroy]

      def index
        authorize Tag
        @tags = policy_scope(Current.organization.tags).order(:name)
      end

      def create
        @tag = Current.organization.tags.new(permitted(:name))
        authorize @tag
        @tag.save!
        render :show, status: :created
      end

      def update
        @tag.update!(permitted(:name))
        render :show
      end

      def destroy
        @tag.destroy!
        head :no_content
      end

      private
        def set_tag
          @tag = Current.organization.tags.find(params[:id])
          authorize @tag
        end
    end
  end
end
