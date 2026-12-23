module Api
  module V1
    # The signed-in user's own organization: name, brand color, time zone, business hours.
    class OrganizationController < BaseController
      def show
        authorize Current.organization
        @organization = Current.organization
      end

      def update
        @organization = Current.organization
        authorize @organization
        @organization.update!(organization_params)
        render :show
      end

      private
        def organization_params
          attributes = permitted(:name, :brand_color, :time_zone)
          # Kept as given so validation can reject anything that is not the documented shape.
          attributes[:business_hours] = params.to_unsafe_h[:business_hours] if params.key?(:business_hours)
          attributes
        end
    end
  end
end
