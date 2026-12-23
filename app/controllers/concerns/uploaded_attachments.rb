# Message attachments taken from the request.
module UploadedAttachments
  extend ActiveSupport::Concern

  private
    # Only real uploads: a string would be read as the signed id of an existing
    # file. Renders the error and returns nil for anything else.
    def uploaded_attachments
      files = Array(params[:attachments]).reject { |file| file == "" }
      return files if files.all?(ActionDispatch::Http::UploadedFile)

      render json: { errors: [ "Attachments must be uploaded files" ] }, status: :unprocessable_content
      nil
    end
end
