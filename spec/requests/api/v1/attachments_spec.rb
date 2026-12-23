require "rails_helper"

RSpec.describe "Attachments", type: :request do
  PNG_BYTES = "\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR".b
  ZIP_BYTES = "PK\x03\x04\x14\x00\x00\x00\x00\x00".b

  let(:organization) { create(:organization) }
  let!(:agent) { create(:user, :agent, organization: organization) }
  let!(:customer) { create(:user, organization: organization) }
  let(:ticket) { create(:ticket, :open, organization: organization, requester: customer) }
  let(:messages_path) { "/api/v1/tickets/#{ticket.number}/messages" }

  def upload(name, data = "hello", type = "text/plain")
    Rack::Test::UploadedFile.new(StringIO.new(data), type, true, original_filename: name)
  end

  def png(name = "shot.png")
    upload(name, PNG_BYTES, "image/png")
  end

  def reply(files, **params)
    post messages_path, params: { body: "See attached", attachments: files, **params }
  end

  # A message with one attachment, made without going through the API.
  def attached(internal: false, name: "shot.png", data: PNG_BYTES, type: "image/png")
    message = create(:ticket_message, ticket: ticket, author: internal ? agent : customer, internal: internal)
    message.attachments.attach(io: StringIO.new(data), filename: name, content_type: type)
    message.attachments.sole
  end

  def expect_rejected(error)
    expect(response).to have_http_status(:unprocessable_content)
    expect(json["errors"]).to eq([ error ])
    expect(ticket.messages.count).to eq(0)
    expect(ActiveStorage::Blob.count).to eq(0)
  end

  describe "POST /tickets/:number/messages with files" do
    before { sign_in_as(customer) }

    it "stores them and describes them in the response and the list" do
      reply [ png, upload("notes.txt") ]

      expect(response).to have_http_status(:created)
      first, second = ActiveStorage::Attachment.order(:id).to_a
      expected = [
        { "id" => first.id, "filename" => "shot.png", "byte_size" => PNG_BYTES.bytesize,
          "content_type" => "image/png", "url" => "/api/v1/attachments/#{first.id}" },
        { "id" => second.id, "filename" => "notes.txt", "byte_size" => 5,
          "content_type" => "text/plain", "url" => "/api/v1/attachments/#{second.id}" }
      ]
      expect(json["message"]["attachments"]).to eq(expected)
      expect(first.blob.download).to eq(PNG_BYTES)

      get messages_path
      expect(json["messages"].sole["attachments"]).to eq(expected)
    end

    it "gives a message without files an empty list" do
      post messages_path, params: { body: "No files" }, as: :json

      expect(json["message"]["attachments"]).to eq([])
    end

    it "accepts internal notes with files from staff" do
      reset!
      sign_in_as(agent)

      reply [ png ], internal: "true"

      expect(response).to have_http_status(:created)
      expect(ticket.messages.sole).to have_attributes(internal: true)
      expect(ticket.messages.sole.attachments.count).to eq(1)
    end

    {
      "photo.jpg" => [ "\xFF\xD8\xFF\xE0".b, "image/jpeg", "image/jpeg" ],
      "anim.gif" => [ "GIF89a....", "image/gif", "image/gif" ],
      "pic.webp" => [ "RIFF\x00\x00\x00\x00WEBPVP8 ".b, "image/webp", "image/webp" ],
      "doc.pdf" => [ "%PDF-1.4\n", "application/pdf", "application/pdf" ],
      "data.csv" => [ "a,b\n1,2\n", "text/csv", "text/csv" ],
      "windows.csv" => [ "a,b\n1,2\n", "application/vnd.ms-excel", "text/csv" ],
      "server.log" => [ "INFO started\n", "application/octet-stream", "text/x-log" ],
      "bundle.zip" => [ ZIP_BYTES, "application/x-zip-compressed", "application/zip" ],
      "letter.docx" => [ ZIP_BYTES, "application/octet-stream",
                         "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ],
      "sheet.xlsx" => [ ZIP_BYTES, "application/octet-stream",
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ]
    }.each do |name, (data, sent_as, stored_as)|
      it "allows #{name}" do
        reply [ upload(name, data, sent_as) ]

        expect(response).to have_http_status(:created)
        expect(json["message"]["attachments"].sole["content_type"]).to eq(stored_as)
      end
    end

    {
      "a program posing as an image" => [ "a.png", "MZ\x90\x00\x03\x00\x00\x00".b, "image/png" ],
      "HTML posing as text" => [ "a.txt", "<!DOCTYPE html><script>alert(1)</script>", "text/plain" ],
      "SVG" => [ "a.svg", "<svg xmlns='http://www.w3.org/2000/svg'/>", "image/svg+xml" ],
      "a legacy spreadsheet" => [ "a.xls", "\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1".b, "application/vnd.ms-excel" ]
    }.each do |what, (name, data, sent_as)|
      it "rejects #{what} without saving the message" do
        reply [ png, upload(name, data, sent_as) ]

        expect_rejected "File type not allowed"
      end
    end

    it "accepts a file of exactly 5 MB" do
      reply [ upload("big.txt", "a" * 5.megabytes) ]

      expect(response).to have_http_status(:created)
    end

    it "rejects a file over 5 MB" do
      reply [ upload("big.txt", "a" * 6.megabytes) ]

      expect_rejected "Attachments must be 5 MB or smaller"
    end

    it "accepts 5 files and rejects a 6th" do
      reply Array.new(6) { |i| upload("#{i}.txt") }
      expect_rejected "At most 5 attachments"

      reply Array.new(5) { |i| upload("#{i}.txt") }
      expect(response).to have_http_status(:created)
    end

    it "rejects values that are not uploaded files" do
      post messages_path, params: { body: "Hi", attachments: [ "some-signed-id" ] }, as: :json

      expect_rejected "Attachments must be uploaded files"
    end

    it "still requires the CSRF token on multipart requests" do
      with_forgery_protection do
        reply [ png ]
        expect(response).to have_http_status(:unprocessable_content)
        expect(json).to eq("error" => "invalid_csrf_token")

        get "/api/v1/me"
        post messages_path, params: { body: "With token", attachments: [ png ] },
                            headers: { "X-CSRF-Token" => cookies["CSRF-TOKEN"] }
        expect(response).to have_http_status(:created)
      end
    end
  end

  describe "GET /attachments/:id" do
    it "sends an image inline, unsniffable" do
      attachment = attached
      sign_in_as(customer)

      get "/api/v1/attachments/#{attachment.id}"

      expect(response).to have_http_status(:ok)
      expect(response.body.b).to eq(PNG_BYTES)
      expect(response.media_type).to eq("image/png")
      expect(response.headers["Content-Disposition"]).to start_with("inline;").and include("shot.png")
      expect(response.headers["X-Content-Type-Options"]).to eq("nosniff")
    end

    it "sends a PDF inline and other files as downloads" do
      pdf = attached(name: "a.pdf", data: "%PDF-1.4\n", type: "application/pdf")
      text = attached(name: "a.txt", data: "hello", type: "text/plain")
      sign_in_as(agent)

      get "/api/v1/attachments/#{pdf.id}"
      expect(response.headers["Content-Disposition"]).to start_with("inline;")

      get "/api/v1/attachments/#{text.id}"
      expect(response.headers["Content-Disposition"]).to start_with("attachment;")
      expect(response.body).to eq("hello")
    end

    it "lets staff, but not the customer, fetch an internal note's attachment" do
      attachment = attached(internal: true)

      sign_in_as(agent)
      get "/api/v1/attachments/#{attachment.id}"
      expect(response).to have_http_status(:ok)

      reset!
      sign_in_as(customer)
      get "/api/v1/attachments/#{attachment.id}"
      expect(response).to have_http_status(:not_found)
      expect(json).to eq("error" => "not_found")
    end

    it "returns 404 to another customer and to another organization" do
      attachment = attached

      sign_in_as(create(:user, organization: organization))
      get "/api/v1/attachments/#{attachment.id}"
      expect(response).to have_http_status(:not_found)

      reset!
      sign_in_as(create(:user, :admin))
      get "/api/v1/attachments/#{attachment.id}"
      expect(response).to have_http_status(:not_found)
    end

    it "returns 404 for an unknown id" do
      sign_in_as(agent)

      get "/api/v1/attachments/999999"

      expect(response).to have_http_status(:not_found)
    end

    it "requires a session" do
      get "/api/v1/attachments/#{attached.id}"

      expect(response).to have_http_status(:unauthorized)
    end

    it "is the only way in: Active Storage's own routes are not drawn" do
      blob = attached.blob

      get "/rails/active_storage/blobs/redirect/#{blob.signed_id}/shot.png"
      expect(response).to have_http_status(:not_found)

      get "/rails/active_storage/blobs/proxy/#{blob.signed_id}/shot.png"
      expect(response).to have_http_status(:not_found)

      expect(Rails.application.routes.routes.map { |route| route.path.spec.to_s })
        .to all(satisfy { |path| !path.start_with?("/rails/active_storage", "/active_storage_db") })
    end
  end
end
