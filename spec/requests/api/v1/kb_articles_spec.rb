require "rails_helper"

RSpec.describe "Staff knowledge base", type: :request do
  let(:organization) { create(:organization) }
  let(:agent) { create(:user, :agent, organization: organization) }
  let(:lead) { create(:user, :lead, organization: organization) }
  let(:customer) { create(:user, organization: organization) }
  let(:draft) { create(:kb_article, organization: organization, title: "Draft one") }
  let(:published) { create(:kb_article, :published, organization: organization, title: "Live one") }

  describe "articles" do
    it "lets an agent create and edit drafts, any author's" do
      category = create(:kb_category, organization: organization)
      sign_in_as(agent)

      post "/api/v1/kb_articles", params: { title: "VPN help", body: "# VPN", kb_category_id: category.id }, as: :json
      expect(response).to have_http_status(:created)
      expect(json["article"]).to include("slug" => "vpn-help", "status" => "draft", "body" => "# VPN")
      expect(json.dig("article", "author", "id")).to eq(agent.id)
      expect(json.dig("article", "category", "id")).to eq(category.id)

      patch "/api/v1/kb_articles/#{draft.id}", params: { body: "Better" }, as: :json
      expect(response).to have_http_status(:ok)
      expect(draft.reload.body).to eq("Better")
    end

    it "forbids an agent to publish, unpublish, edit published articles, pick slugs or delete" do
      sign_in_as(agent)

      post "/api/v1/kb_articles", params: { title: "T", body: "B", status: "published" }, as: :json
      expect(response).to have_http_status(:forbidden)
      post "/api/v1/kb_articles", params: { title: "T", slug: "mine" }, as: :json
      expect(response).to have_http_status(:forbidden)
      patch "/api/v1/kb_articles/#{draft.id}", params: { status: "published" }, as: :json
      expect(response).to have_http_status(:forbidden)
      patch "/api/v1/kb_articles/#{published.id}", params: { status: "draft" }, as: :json
      expect(response).to have_http_status(:forbidden)
      patch "/api/v1/kb_articles/#{published.id}", params: { body: "Changed" }, as: :json
      expect(response).to have_http_status(:forbidden)
      patch "/api/v1/kb_articles/#{draft.id}", params: { slug: "other" }, as: :json
      expect(response).to have_http_status(:forbidden)
      delete "/api/v1/kb_articles/#{draft.id}"
      expect(response).to have_http_status(:forbidden)

      expect(draft.reload).to have_attributes(status: "draft", slug: "draft-one")
      expect(published.reload.status).to eq("published")
      expect(organization.kb_articles.count).to eq(2)
    end

    it "lets a lead publish, edit the slug and delete" do
      sign_in_as(lead)

      patch "/api/v1/kb_articles/#{draft.id}", params: { status: "published", slug: "new-slug" }, as: :json
      expect(response).to have_http_status(:ok)
      expect(json["article"]).to include("status" => "published", "slug" => "new-slug")
      expect(json.dig("article", "published_at")).to be_present

      patch "/api/v1/kb_articles/#{draft.id}", params: { slug: published.slug }, as: :json
      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to eq([ "Slug has already been taken" ])

      delete "/api/v1/kb_articles/#{draft.id}"
      expect(response).to have_http_status(:no_content)
    end

    it "treats a null body as empty" do
      sign_in_as(lead)

      patch "/api/v1/kb_articles/#{draft.id}", params: { body: nil }, as: :json
      expect(response).to have_http_status(:ok)
      expect(draft.reload.body).to eq("")

      patch "/api/v1/kb_articles/#{published.id}", params: { body: nil }, as: :json
      expect(response).to have_http_status(:unprocessable_content)
    end

    it "names the slug when a concurrent write wins the race for it" do
      sign_in_as(lead)
      category = create(:kb_category, organization: organization)
      other = create(:kb_category, organization: organization)
      article_id, taken = draft.id, published.slug
      # The other request commits between validation and insert.
      allow_any_instance_of(ActiveRecord::Validations::UniquenessValidator).to receive(:validate_each)

      patch "/api/v1/kb_articles/#{article_id}", params: { slug: taken }, as: :json
      expect(response).to have_http_status(:unprocessable_content)
      expect(json["errors"]).to eq([ "Slug has already been taken" ])

      patch "/api/v1/kb_categories/#{other.id}", params: { slug: category.slug }, as: :json
      expect(json["errors"]).to eq([ "Slug has already been taken" ])
    end

    it "searches with only the first 200 characters of q" do
      published
      sign_in_as(agent)

      get "/api/v1/kb_articles", params: { q: "Live#{' ' * 200}nomatch" }

      expect(json["articles"].pluck("title")).to eq([ "Live one" ])
    end

    it "rejects an unknown status" do
      sign_in_as(lead)

      patch "/api/v1/kb_articles/#{draft.id}", params: { status: "archived" }, as: :json

      expect(response).to have_http_status(:unprocessable_content)
    end

    it "lists with status, category and search filters" do
      draft
      published
      sign_in_as(agent)

      get "/api/v1/kb_articles"
      expect(json["articles"].pluck("title")).to contain_exactly("Draft one", "Live one")
      get "/api/v1/kb_articles", params: { status: "draft" }
      expect(json["articles"].pluck("title")).to eq([ "Draft one" ])
      get "/api/v1/kb_articles", params: { q: "liv" }
      expect(json["articles"].pluck("title")).to eq([ "Live one" ])
      get "/api/v1/kb_articles", params: { kb_category_id: create(:kb_category, organization: organization).id }
      expect(json["articles"]).to eq([])
      get "/api/v1/kb_articles/#{draft.id}"
      expect(json.dig("article", "body")).to be_present
    end

    it "is closed to customers and to other organizations" do
      sign_in_as(customer)
      get "/api/v1/kb_articles"
      expect(response).to have_http_status(:forbidden)
      get "/api/v1/kb_articles/#{published.id}"
      expect(response).to have_http_status(:forbidden)
      post "/api/v1/kb_articles", params: { title: "No" }, as: :json
      expect(response).to have_http_status(:forbidden)

      reset!
      sign_in_as(create(:user, :admin))
      get "/api/v1/kb_articles/#{draft.id}"
      expect(response).to have_http_status(:not_found)
      post "/api/v1/kb_articles", params: { title: "X", kb_category_id: create(:kb_category, organization: organization).id },
                                  as: :json
      expect(response).to have_http_status(:not_found)
    end
  end

  describe "categories" do
    it "lets staff list and only leads and admins change them" do
      sign_in_as(agent)
      post "/api/v1/kb_categories", params: { name: "Getting started" }, as: :json
      expect(response).to have_http_status(:forbidden)

      reset!
      sign_in_as(lead)
      post "/api/v1/kb_categories", params: { name: "Getting started", icon: "rocket", position: 1 }, as: :json
      expect(response).to have_http_status(:created)
      expect(json["category"]).to include("slug" => "getting-started", "icon" => "rocket", "position" => 1)
      id = json.dig("category", "id")

      patch "/api/v1/kb_categories/#{id}", params: { description: "Basics" }, as: :json
      expect(json.dig("category", "description")).to eq("Basics")

      reset!
      sign_in_as(agent)
      get "/api/v1/kb_categories"
      expect(json["categories"].pluck("name")).to eq([ "Getting started" ])

      article = create(:kb_article, organization: organization, kb_category_id: id)
      reset!
      sign_in_as(lead)
      delete "/api/v1/kb_categories/#{id}"
      expect(response).to have_http_status(:no_content)
      expect(article.reload.kb_category_id).to be_nil
    end

    it "is closed to customers" do
      sign_in_as(customer)

      get "/api/v1/kb_categories"

      expect(response).to have_http_status(:forbidden)
    end
  end
end
