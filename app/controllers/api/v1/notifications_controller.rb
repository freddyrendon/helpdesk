module Api
  module V1
    class NotificationsController < BaseController
      LIMIT = 50

      def index
        authorize Notification
        notifications = policy_scope(Current.organization.notifications)
        @notifications = notifications.inbox_order.includes(:ticket).limit(LIMIT)
        @unread_count = notifications.unread.count
      end

      # {ids: [...]} or {all: true}
      def read
        authorize Notification
        notifications = policy_scope(Current.organization.notifications).unread
        unless ActiveModel::Type::Boolean.new.cast(params[:all]) == true
          return render json: { errors: [ "Pass ids or all: true" ] }, status: :unprocessable_content if params[:ids].blank?

          notifications = notifications.where(id: Array(params[:ids]).map(&:to_s))
        end

        notifications.update_all(read_at: Time.current)
        render json: { unread_count: policy_scope(Current.organization.notifications).unread.count }
      end
    end
  end
end
