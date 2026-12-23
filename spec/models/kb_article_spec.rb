require "rails_helper"

RSpec.describe KbArticle, type: :model do
  let(:organization) { create(:organization) }

  it "builds slugs from the title, unique per organization" do
    slugs = Array.new(3) { create(:kb_article, organization: organization, title: "Reset your password!").slug }

    expect(slugs).to eq(%w[reset-your-password reset-your-password-2 reset-your-password-3])
    expect(create(:kb_article, title: "Reset your password!").slug).to eq("reset-your-password")
  end

  it "never takes the slug the suggest route uses, and copes with unsluggable titles" do
    expect(create(:kb_article, organization: organization, title: "Suggest").slug).to eq("suggest-2")
    expect(create(:kb_article, organization: organization, title: "???").slug).to eq("article")
    expect(build(:kb_article, organization: organization, slug: "suggest")).not_to be_valid
    expect(build(:kb_article, organization: organization, slug: "Has Space")).not_to be_valid
  end

  it "stamps published_at only while published, and needs a body to publish" do
    article = create(:kb_article, organization: organization)
    expect(article.published_at).to be_nil

    article.update!(status: "published")
    expect(article.published_at).to be_present

    article.update!(status: "draft")
    expect(article.published_at).to be_nil
    expect(build(:kb_article, :published, organization: organization, body: "")).not_to be_valid
  end

  it "ranks title matches above body matches and matches prefixes" do
    in_body = create(:kb_article, organization: organization, title: "Office setup", body: "About the printer")
    in_title = create(:kb_article, organization: organization, title: "Printer jams", body: "Open the tray")

    expect(organization.kb_articles.search("print").to_a).to eq([ in_title, in_body ])
  end

  it "goes away with its organization, votes and categories included" do
    category = create(:kb_category, organization: organization)
    article = create(:kb_article, organization: organization, kb_category: category)
    article.record_vote!("voter", true)

    expect { organization.destroy! }
      .to change(KbArticle, :count).by(-1).and change(KbCategory, :count).by(-1).and change(ArticleVote, :count).by(-1)
  end
end
