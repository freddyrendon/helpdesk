module Api
  module V1
    module Portal
      # A customer's reply: always public, never changes the status by itself.
      class MessagesController < CustomerController
        include UploadedAttachments
        include MessageRateLimit

        before_action :set_ticket

        def create
          authorize TicketMessage.new(ticket: @ticket), :create?
          files = uploaded_attachments
          return unless files

          @message = TicketUpdater.new(@ticket, actor: Current.user)
                                  .add_message(body: params[:body].to_s, attachments: files)
          render "api/v1/ticket_messages/show", status: :created
        end
      end
    end
  end
end
