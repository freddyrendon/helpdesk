module Api
  module V1
    module Portal
      # Signed-in portal pages: the customer's own organization only (another's
      # slug is 404), and customers only (staff are 403).
      class CustomerController < BaseController
        before_action :require_own_portal

        private
          def require_own_portal
            raise ActiveRecord::RecordNotFound unless portal_organization == Current.organization
            raise Pundit::NotAuthorizedError unless Current.user.customer?
          end

          def set_ticket
            @ticket = policy_scope(Current.organization.tickets).find_by!(number: params[:number])
          end
      end
    end
  end
end
