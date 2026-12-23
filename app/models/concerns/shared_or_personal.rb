# Records that are either shared by the whole organization (no owner) or
# personal to one staff member.
module SharedOrPersonal
  extend ActiveSupport::Concern

  included do
    include TenantScoped

    belongs_to :user, optional: true

    before_validation { self.user = nil if shared? }

    validates :shared, inclusion: { in: [ true, false ] }
    validates :user, presence: true, unless: :shared?

    scope :visible_to, ->(user) { where(shared: true).or(where(user_id: user.id)) }
  end
end
