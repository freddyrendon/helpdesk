class TeamMembership < ApplicationRecord
  belongs_to :team
  belongs_to :user

  validates :user_id, uniqueness: { scope: :team_id }
  validate :user_is_staff_of_the_same_organization

  private
    def user_is_staff_of_the_same_organization
      return unless team && user

      errors.add(:user, "must belong to the same organization") if user.organization_id != team.organization_id
      errors.add(:user, "must be a staff member") unless user.staff?
    end
end
