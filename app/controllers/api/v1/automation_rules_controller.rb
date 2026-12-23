module Api
  module V1
    class AutomationRulesController < BaseController
      before_action :set_automation_rule, only: %i[show update destroy]

      def index
        authorize AutomationRule
        @automation_rules = policy_scope(Current.organization.automation_rules).ordered
      end

      def show
      end

      def create
        @automation_rule = Current.organization.automation_rules.new(automation_rule_params)
        authorize @automation_rule
        @automation_rule.position = Current.organization.automation_rules.maximum(:position).to_i + 1
        @automation_rule.save!
        render :show, status: :created
      end

      def update
        @automation_rule.update!(automation_rule_params)
        render :show
      end

      def destroy
        @automation_rule.destroy!
        head :no_content
      end

      # ids: every rule of the organization, in the new order.
      def reorder
        authorize AutomationRule
        ids = params[:ids].is_a?(Array) ? params[:ids].map(&:to_s) : []
        rules = Current.organization.automation_rules
        by_id = rules.index_by { |rule| rule.id.to_s }
        # Another organization's (or a deleted) rule.
        raise ActiveRecord::RecordNotFound if (ids - by_id.keys).any?

        unless ids.sort == by_id.keys.sort
          return render json: { errors: [ "Ids must list every rule exactly once" ] }, status: :unprocessable_content
        end

        AutomationRule.transaction do
          ids.each.with_index(1) { |id, position| by_id[id].update_columns(position: position, updated_at: Time.current) }
        end
        @automation_rules = rules.ordered
        render :index
      end

      private
        def set_automation_rule
          @automation_rule = Current.organization.automation_rules.find(params[:id])
          authorize @automation_rule
        end

        def automation_rule_params
          attributes = permitted(:name, :active, :trigger).to_h
          # Taken whole, so the model can reject bad shapes instead of dropping them.
          %i[conditions actions].each do |key|
            attributes[key] = plain(params[key]) if params.key?(key)
          end
          attributes
        end

        def plain(value)
          case value
          when Array then value.map { |item| plain(item) }
          when ActionController::Parameters then value.to_unsafe_h
          else value
          end
        end
    end
  end
end
