module Api
  module V1
    # Optional AI assist for staff. Without ANTHROPIC_API_KEY the endpoints do not
    # exist. Nothing here changes a ticket: staff decide what to do with the answer.
    class AiController < BaseController
      # The order matters: calls that are refused do not use up the limit.
      before_action :require_ai
      before_action { authorize :ai, :use? }
      rate_limit to: 20, within: 1.hour, by: -> { Current.user.id },
                 with: -> { render_error "rate_limited", :too_many_requests }
      # Demo visitors are many users, so the spend is bounded by address and workspace too.
      rate_limit to: 30, within: 1.hour, name: "ip",
                 with: -> { render_error "rate_limited", :too_many_requests }
      rate_limit to: 60, within: 1.hour, by: -> { Current.organization.id }, name: "organization",
                 with: -> { render_error "rate_limited", :too_many_requests }
      before_action :set_ticket, only: %i[summary suggest_reply]

      rescue_from AiAssistant::Error do
        render_error "ai_unavailable", :bad_gateway
      end

      def summary
        render json: { summary: AiAssistant.new.summarize(@ticket) }
      end

      def suggest_reply
        render json: { body: AiAssistant.new.suggest_reply(@ticket) }
      end

      def triage
        ticket = permitted(:subject, :description).to_h
        missing = %w[subject description].select { |field| ticket[field].to_s.strip.empty? }
        if missing.any?
          return render json: { errors: missing.map { |field| "#{field.capitalize} can't be blank" } },
                        status: :unprocessable_content
        end

        long = ticket.keys.select { |field| ticket[field].to_s.length > ApplicationRecord::TEXT_LIMIT }
        if long.any?
          message = "is too long (maximum is #{ApplicationRecord::TEXT_LIMIT} characters)"
          return render json: { errors: long.map { |field| "#{field.capitalize} #{message}" } },
                        status: :unprocessable_content
        end

        render json: AiAssistant.new.triage(subject: ticket["subject"].to_s,
                                            description: ticket["description"].to_s,
                                            categories: Current.organization.categories.order(:name).to_a)
      end

      private
        def require_ai
          render_error "not_found", :not_found unless AiAssistant.enabled?
        end

        def set_ticket
          @ticket = policy_scope(Current.organization.tickets).find_by!(number: params[:ticket_number])
        end
    end
  end
end
