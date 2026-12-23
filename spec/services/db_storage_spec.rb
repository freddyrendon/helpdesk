require "rails_helper"

# Production keeps files in Postgres (active_storage_db), which no other spec exercises.
RSpec.describe "The :db storage service" do
  let(:service) { ActiveStorage::Blob.services.fetch(:db) }

  it "stores, reads and deletes a file" do
    data = "\x00\x01binary".b

    service.upload("some-key", StringIO.new(data), checksum: Digest::MD5.base64digest(data))

    expect(service.download("some-key")).to eq(data)
    expect(service.download_chunk("some-key", 2...5)).to eq("bin")
    service.delete("some-key")
    expect(service.exist?("some-key")).to be(false)
  end
end
