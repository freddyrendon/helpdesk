module Api
  module V1
    class SlaPoliciesController < BaseController
      def index
        authorize SlaPolicy
        @sla_policies = policy_scope(Current.organization.sla_policies).by_priority
      end

      def update
        @sla_policy = Current.organization.sla_policies.find(params[:id])
        authorize @sla_policy
        @sla_policy.update!(permitted(:first_response_minutes, :resolution_minutes))
        render :show
      end
    end
  end
end
