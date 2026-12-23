module Api
  module V1
    module Directory
      # The organization's people, for staff pickers and @mention autocomplete.
      # Managing users stays in Api::V1::UsersController.
      class UsersController < BaseController
        include Pagy::Method

        PER_PAGE = 25
        MAX_PER_PAGE = 100
        MAX_QUERY_LENGTH = 200

        def index
          authorize User, :directory?
          users = policy_scope(Current.organization.users, policy_scope_class: UserPolicy::DirectoryScope)
          @pagy, @users = pagy(:offset, filtered(users).order(:name, :id),
                               limit: PER_PAGE, limit_key: "per_page", client_limit: MAX_PER_PAGE)
        end

        private
          def filtered(users)
            users = users.where(active: ActiveModel::Type::Boolean.new.cast(params[:active]) != false)
            users = with_role(users, params[:role].to_s) if params[:role].present?
            users = matching(users, params[:q].to_s.first(MAX_QUERY_LENGTH)) if params[:q].present?
            users
          end

          # An unknown role matches nobody.
          def with_role(users, role)
            users.where(role: role == "staff" ? User::STAFF_ROLES : role)
          end

          def matching(users, query)
            pattern = "%#{User.sanitize_sql_like(query)}%"
            users.where("users.name ILIKE :pattern OR users.email ILIKE :pattern", pattern: pattern)
          end
      end
    end
  end
end
