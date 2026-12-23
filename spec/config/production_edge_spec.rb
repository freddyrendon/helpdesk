require "rails_helper"

# The two Rack pieces production.rb adds in front of the app.
RSpec.describe "Production edge" do
  describe "client IP behind Render" do
    def remote_ip(forwarded_for)
      seen = nil
      app = ->(env) { seen = ActionDispatch::Request.new(env).remote_ip; [ 200, {}, [] ] }
      proxies = ActionDispatch::RemoteIp::TRUSTED_PROXIES + CloudflareIps::RANGES
      ActionDispatch::RemoteIp.new(app, true, proxies)
                              .call("REMOTE_ADDR" => "10.0.0.5", "HTTP_X_FORWARDED_FOR" => forwarded_for)
      seen
    end

    it "is the address Cloudflare saw, not the edge or Render's hop" do
      expect(remote_ip("203.0.113.7, 172.70.1.2, 10.1.2.3")).to eq("203.0.113.7")
    end

    it "ignores what the client wrote into the header itself" do
      expect(remote_ip("198.51.100.99, 203.0.113.7, 172.70.1.2")).to eq("203.0.113.7")
    end
  end

  describe StaticCacheControl do
    def cache_control(path, status: 200)
      app = ->(_env) { [ status, { "cache-control" => "no-cache" }, [] ] }
      described_class.new(app).call("PATH_INFO" => path)[1]["cache-control"]
    end

    it "lets hashed assets be cached for good" do
      expect(cache_control("/assets/index-abc123.js")).to eq(StaticCacheControl::IMMUTABLE)
    end

    it "leaves everything else, and missing assets, to be revalidated" do
      expect(cache_control("/index.html")).to eq("no-cache")
      expect(cache_control("/assets/gone.js", status: 404)).to eq("no-cache")
    end
  end
end
