module Api
  module V1
    class SavedViewsController < BaseController
      include SharedOrPersonalRecords

      before_action :set_saved_view, only: %i[update destroy]

      def index
        authorize SavedView
        @saved_views = policy_scope(Current.organization.saved_views).order(shared: :desc, position: :asc, id: :asc)
      end

      def create
        @saved_view = Current.organization.saved_views.new
        save_record(@saved_view, saved_view_params)
        render :show, status: :created
      end

      def update
        save_record(@saved_view, saved_view_params)
        render :show
      end

      def destroy
        @saved_view.destroy!
        head :no_content
      end

      private
        def set_saved_view
          @saved_view = Current.organization.saved_views.find(params[:id])
          authorize @saved_view
        end

        def saved_view_params
          attributes = permitted(:name, :shared, :position, :icon).to_h
          return attributes unless params.key?(:filters)

          # Taken whole, so the model can reject unknown keys instead of dropping them.
          filters = params[:filters]
          attributes.merge(filters: filters.respond_to?(:to_unsafe_h) ? filters.to_unsafe_h : filters)
        end
    end
  end
end
