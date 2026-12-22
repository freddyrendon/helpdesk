module Api
  module V1
    class UsersController < BaseController
      before_action :set_user, only: %i[show update deactivate]

      def index
        authorize User
        @users = policy_scope(Current.organization.users).order(:name, :id)
      end

      def show
      end

      def create
        @user = Current.organization.users.new(permitted(:name, :email, :password, :role, :title))
        authorize @user
        @user.save!
        render :show, status: :created
      end

      def update
        @user.update!(permitted(:name, :email, :role, :title, :active))
        render :show
      end

      def deactivate
        @user.update!(active: false)
        render :show
      end

      private
        def set_user
          @user = Current.organization.users.find(params[:id])
          authorize @user
        end
    end
  end
end
