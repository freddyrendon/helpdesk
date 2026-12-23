module Api
  module V1
    class MeController < BaseController
      def show
        authorize Current.user, :me?
      end
    end
  end
end
