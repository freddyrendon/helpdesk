module Api
  module V1
    class TicketMessagesController < BaseController
      before_action :set_ticket

      def index
        authorize @ticket, :show?
        @messages = policy_scope(@ticket.messages).chronological.includes(:author).with_attached_attachments
      end

      def create
        internal = Current.user.staff? && ActiveModel::Type::Boolean.new.cast(params[:internal]) == true
        authorize TicketMessage.new(ticket: @ticket, internal: internal), :create?

        status = params[:status].presence if Current.user.staff?
        # Setting the status is a ticket change, so it needs the same right as PATCH.
        authorize @ticket, :update? if status
        # Only real uploads: a string would be read as the signed id of an existing file.
        files = Array(params[:attachments]).reject { |file| file == "" }
        unless files.all?(ActionDispatch::Http::UploadedFile)
          return render json: { errors: [ "Attachments must be uploaded files" ] }, status: :unprocessable_content
        end

        updater = TicketUpdater.new(@ticket, actor: Current.user)
        @message = updater.add_message(body: params[:body].to_s, internal: internal, status: status,
                                       attachments: files)
        render :show, status: :created
      end

      private
        def set_ticket
          @ticket = policy_scope(Current.organization.tickets).find_by!(number: params[:ticket_number])
        end
    end
  end
end
