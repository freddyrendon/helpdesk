require "rails_helper"

RSpec.describe "SPA fallback", type: :request do
  let(:public_dir) { Pathname(Dir.mktmpdir) }

  before do
    public_dir.join("index.html").write("<!doctype html><title>Help Desk</title>")
    allow(Rails).to receive(:public_path).and_return(public_dir)
  end

  after { public_dir.rmtree }

  # "/" is left out: the static server answers it before the router does.
  it "serves index.html, uncached, for a page the router owns" do
    %w[/demo /app/tickets/12 /o/acme/kb/reset-your-password].each do |path|
      get path, headers: { "Accept" => "text/html" }

      expect(response).to have_http_status(:ok), path
      expect(response.media_type).to eq("text/html")
      expect(response.body).to include("<title>Help Desk</title>")
      expect(response.headers["Cache-Control"]).to eq("no-cache")
    end
  end

  it "serves a client that accepts anything" do
    get "/demo", headers: { "Accept" => "*/*" }

    expect(response.media_type).to eq("text/html")
  end

  it "leaves the server's own paths alone" do
    %w[/api /api/v1/nope /cable/x /rails/active_storage/blobs/1 /assets/gone.js /letter_opener/x /up/x].each do |path|
      get path, headers: { "Accept" => "text/html" }

      expect(response.body).not_to include("<title>Help Desk</title>"), path
      expect(response).to have_http_status(:not_found), path
    end
  end

  it "is for HTML only" do
    get "/demo", headers: { "Accept" => "application/json" }
    expect(response).to have_http_status(:not_found)

    get "/favicon.png"
    expect(response).to have_http_status(:not_found)
  end

  it "keeps emailed tokens out of Referer headers" do
    %w[/accept-invite /reset-password].each do |path|
      get path, params: { token: "secret" }, headers: { "Accept" => "text/html" }

      expect(response.headers["Referrer-Policy"]).to eq("strict-origin"), path
    end
  end

  it "is a 404 when the SPA has not been built" do
    public_dir.join("index.html").delete

    get "/demo", headers: { "Accept" => "text/html" }

    expect(response).to have_http_status(:not_found)
  end
end
