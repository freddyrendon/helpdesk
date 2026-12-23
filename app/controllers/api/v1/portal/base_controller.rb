module Api
  module V1
    module Portal
      # An organization's portal, named by slug. Unknown and template
      # organizations are 404.
      class BaseController < Api::V1::BaseController
        private
          def portal_organization
            @portal_organization ||= Organization.with_portal.find_by!(slug: params[:org_slug])
          end
      end
    end
  end
end
