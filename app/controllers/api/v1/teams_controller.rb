module Api
  module V1
    class TeamsController < BaseController
      before_action :set_team, only: %i[update destroy]

      def index
        authorize Team
        @teams = policy_scope(Current.organization.teams).order(:name).includes(:members)
      end

      def create
        @team = Current.organization.teams.new
        authorize @team
        save_team
        render :show, status: :created
      end

      def update
        save_team
        render :show
      end

      def destroy
        @team.destroy!
        head :no_content
      end

      private
        def set_team
          @team = Current.organization.teams.find(params[:id])
          authorize @team
        end

        def save_team
          Team.transaction do
            @team.assign_attributes(permitted(:name, :description))
            @team.members = Current.organization.users.find(Array(params[:member_ids])) if params.key?(:member_ids)
            @team.save!
          end
        end
    end
  end
end
