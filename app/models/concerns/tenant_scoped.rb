# For records owned by an organization. Adds no default scope: queries must go
# through Current.organization's associations.
module TenantScoped
  extend ActiveSupport::Concern

  included do
    belongs_to :organization

    validate :associations_share_organization
  end

  private
    def associations_share_organization
      self.class.reflect_on_all_associations(:belongs_to).each do |reflection|
        next if reflection.name == :organization
        next unless new_record? || will_save_change_to_attribute?(:organization_id) ||
                    will_save_change_to_attribute?(reflection.foreign_key)

        other = public_send(reflection.name)
        next unless other.respond_to?(:organization_id)
        next if other.organization_id == organization_id

        errors.add(reflection.name, "must belong to the same organization")
      end
    end
end
