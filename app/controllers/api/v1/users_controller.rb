module Api
  module V1
    class UsersController < BaseController
      before_action :set_user, only: %i[show update deactivate resend_invite]

      def index
        authorize User
        @users = policy_scope(Current.organization.users).order(:name, :id)
      end

      def show
      end

      # Without a password the user is emailed an invitation to choose one.
      def create
        attributes = permitted(:name, :email, :password, :role, :title)
        invite = attributes[:password].blank?
        # Nobody ever learns this password.
        attributes = attributes.merge(password: SecureRandom.base58(48), invited_at: Time.current) if invite
        @user = Current.organization.users.new(attributes)
        authorize @user
        @user.save!
        send_invitation if invite
        render :show, status: :created
      end

      def resend_invite
        error = if !@user.invitation_pending? then "User has already set a password"
        elsif !@user.active? then "User is deactivated"
        end
        return render json: { errors: [ error ] }, status: :unprocessable_content if error

        # Revokes the links already sent.
        @user.touch(:invited_at)
        send_invitation
        render :show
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
        def send_invitation
          AccountMailer.with(user: @user).invitation.deliver_later
        end

        def set_user
          @user = Current.organization.users.find(params[:id])
          authorize @user
        end
    end
  end
end
