module Api
  module V1
    class AnalyticsController < BaseController
      rescue_from AnalyticsReport::InvalidRange do |exception|
        render json: { errors: [ exception.message ] }, status: :unprocessable_content
      end

      def show
        authorize :analytics
        report = AnalyticsReport.new(Current.organization, from: params[:from], to: params[:to], **filters)
        render json: report.call
      end

      private
        # Agents see their own tickets only, whatever they ask for. Leads and admins
        # may name any team or staff member of the organization; others are 404.
        def filters
          return { agent: Current.user } unless Current.user.lead_or_admin?

          { team: params[:team_id].presence && Current.organization.teams.find(params[:team_id].to_s),
            agent: params[:agent_id].presence && find_agent(params[:agent_id].to_s) }
        end

        def find_agent(id)
          id == "me" ? Current.user : Current.organization.users.where(role: User::STAFF_ROLES).find(id)
        end
    end
  end
end
