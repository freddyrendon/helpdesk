require "rails_helper"

RSpec.describe "Public help center", type: :request do
  let(:organization) { create(:organization, name: "Acme", brand_color: "#2563eb") }
  let(:category) { create(:kb_category, organization: organization, name: "Accounts") }
  let!(:article) do
    create(:kb_article, :published, organization: organization, kb_category: category,
                                    title: "Reset your password", body: "Use the **reset** link.")
  end
  let!(:draft) { create(:kb_article, organization: organization, kb_category: category, title: "Password secrets") }
  let!(:foreign) { create(:kb_article, :published, title: "Password of another org") }
  let(:base) { "/api/v1/portal/#{organization.slug}" }

  it "shows the organization and its categories with published counts" do
    get base

    expect(response).to have_http_status(:ok)
    expect(json["organization"]).to eq("name" => "Acme", "slug" => organization.slug, "brand_color" => "#2563eb")
    expect(json["categories"]).to contain_exactly(include("name" => "Accounts", "article_count" => 1))
  end

  it "lists and searches published articles of this organization only" do
    get "#{base}/kb"
    expect(json["articles"].pluck("title")).to eq([ "Reset your password" ])

    get "#{base}/kb", params: { q: "passw" }
    expect(json["articles"].pluck("slug")).to eq([ "reset-your-password" ])

    get "#{base}/kb", params: { q: "c'mon & (|" }
    expect(response).to have_http_status(:ok)
    expect(json["articles"]).to eq([])
  end

  it "shows an article's raw markdown and counts the view without touching updated_at" do
    before = article.reload.updated_at

    travel(1.minute) { 2.times { get "#{base}/kb/reset-your-password" } }

    expect(json["article"]).to include("body" => "Use the **reset** link.", "view_count" => 2)
    expect(article.reload).to have_attributes(view_count: 2, updated_at: before)
  end

  it "does not serve drafts or other organizations' articles" do
    [ draft.slug, foreign.slug, "nope" ].each do |slug|
      get "#{base}/kb/#{slug}"
      expect(response).to have_http_status(:not_found)
    end
    post "#{base}/kb/#{draft.slug}/vote", params: { helpful: true }, as: :json
    expect(response).to have_http_status(:not_found)
  end

  it "suggests up to five published titles for a subject being typed" do
    get "#{base}/kb/suggest", params: { q: "I cannot reset my passw" }
    expect(json["articles"]).to eq([ { "title" => "Reset your password", "slug" => "reset-your-password" } ])

    create_list(:kb_article, 6, :published, organization: organization, body: "password")
    get "#{base}/kb/suggest", params: { q: "password" }
    expect(json["articles"].size).to eq(5)

    [ "pa", "  ", "my a to" ].each do |q|
      get "#{base}/kb/suggest", params: { q: q }
      expect(json["articles"]).to eq([])
    end
  end

  it "returns 404 everywhere for template and unknown organizations" do
    organization.update!(template: true)

    [ base, "#{base}/kb", "#{base}/kb/suggest?q=password", "#{base}/kb/#{article.slug}",
      "/api/v1/portal/no-such-org" ].each do |path|
      get path
      expect(response).to have_http_status(:not_found), path
    end
    post "#{base}/kb/#{article.slug}/vote", params: { helpful: true }, as: :json
    expect(response).to have_http_status(:not_found)
  end

  describe "voting" do
    let(:path) { "#{base}/kb/#{article.slug}/vote" }

    it "counts one vote per browser and lets it change" do
      post path, params: { helpful: true }, as: :json
      expect(response).to have_http_status(:ok)
      expect(json).to eq("helpful" => true, "helpful_count" => 1, "not_helpful_count" => 0)
      expect(response.headers["Set-Cookie"].to_s).to include("kb_voter=", "httponly")

      post path, params: { helpful: true }, as: :json
      expect(json).to include("helpful_count" => 1, "not_helpful_count" => 0)

      post path, params: { helpful: false }, as: :json
      expect(json).to include("helpful" => false, "helpful_count" => 0, "not_helpful_count" => 1)
      expect(ArticleVote.count).to eq(1)
    end

    it "counts another browser separately, and a forged cookie gets a fresh identity" do
      post path, params: { helpful: true }, as: :json
      reset!
      cookies["kb_voter"] = "forged"
      post path, params: { helpful: true }, as: :json

      expect(json["helpful_count"]).to eq(2)
      expect(ArticleVote.pluck(:voter_key)).not_to include("forged")
    end

    it "requires a boolean" do
      [ {}, { helpful: "maybe" } ].each do |params|
        post path, params: params, as: :json
        expect(response).to have_http_status(:unprocessable_content)
        expect(json["errors"]).to eq([ "Helpful must be true or false" ])
      end
    end

    it "keeps CSRF protection" do
      with_forgery_protection do
        post path, params: { helpful: true }, as: :json
        expect(json["error"]).to eq("invalid_csrf_token")

        get base
        post path, params: { helpful: true }, headers: { "X-CSRF-Token" => cookies["CSRF-TOKEN"] }, as: :json
        expect(response).to have_http_status(:ok)
      end
    end
  end
end
