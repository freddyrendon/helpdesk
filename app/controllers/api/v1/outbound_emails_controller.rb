module Api
  module V1
    class OutboundEmailsController < BaseController
      include Pagy::Method

      PER_PAGE = 25

      def index
        authorize OutboundEmail
        emails = policy_scope(Current.organization.outbound_emails).order(created_at: :desc, id: :desc)
        @pagy, @outbound_emails = pagy(:offset, emails, limit: PER_PAGE)
      end
    end
  end
end
