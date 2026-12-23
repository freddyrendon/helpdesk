module Api
  module V1
    # The only way to read a ticket's files. Access follows the message: its ticket
    # must be visible to the user, and customers never get internal notes' files.
    # Anything else is 404, so ids reveal nothing.
    class AttachmentsController < BaseController
      def show
        attachment = ActiveStorage::Attachment.find_by!(id: params[:id], record_type: TicketMessage.name,
                                                        name: "attachments")
        ticket = policy_scope(Current.organization.tickets)
                 .find(TicketMessage.where(id: attachment.record_id).pick(:ticket_id))
        policy_scope(ticket.messages).find(attachment.record_id)
        authorize ticket, :show?

        send_file_data(attachment.blob)
      end

      private
        def send_file_data(blob)
          response.headers["X-Content-Type-Options"] = "nosniff"
          # Uploaded by strangers: opened directly, it runs nothing and has no origin.
          response.headers["Content-Security-Policy"] = "sandbox"
          send_data blob.download,
                    filename: blob.filename.sanitized,
                    type: blob.content_type,
                    disposition: TicketMessage::INLINE_TYPES.include?(blob.content_type) ? "inline" : "attachment"
        end
    end
  end
end
