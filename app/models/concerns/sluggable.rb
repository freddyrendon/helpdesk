# A slug unique within the organization, generated on create from `slug_source`
# ("title-2", "title-3" on collisions). The unique index settles races.
module Sluggable
  extend ActiveSupport::Concern

  FORMAT = /\A[a-z0-9_-]+\z/
  MAX_LENGTH = 100

  included do
    before_validation :assign_slug, on: :create

    validates :slug, presence: true, length: { maximum: MAX_LENGTH },
                     format: { with: FORMAT, allow_blank: true,
                               message: "may only use lowercase letters, numbers, hyphens and underscores" },
                     uniqueness: { scope: :organization_id }
    validate :slug_is_not_reserved
  end

  class_methods do
    # Slugs a route would swallow.
    def reserved_slugs = []
  end

  private
    def assign_slug
      return if slug.present? || organization.nil?

      # Leaves room for the numeric suffix.
      base = send(slug_source).to_s.parameterize.first(MAX_LENGTH - 10).presence || model_name.element.split("_").last
      self.slug = base
      suffix = 1
      self.slug = "#{base}-#{suffix += 1}" while slug_taken?
    end

    def slug_taken?
      self.class.reserved_slugs.include?(slug) || self.class.exists?(organization_id: organization_id, slug: slug)
    end

    def slug_is_not_reserved
      errors.add(:slug, "is reserved") if self.class.reserved_slugs.include?(slug)
    end
end
