class User < ApplicationRecord
  include TenantScoped

  ROLES = %w[customer agent lead admin].freeze
  STAFF_ROLES = %w[agent lead admin].freeze
  AVATAR_COLORS = %w[#2563eb #7c3aed #db2777 #dc2626 #d97706 #16a34a #0891b2 #475569].freeze

  has_secure_password reset_token: { expires_in: 30.minutes }
  has_many :sessions, dependent: :delete_all
  has_many :team_memberships, dependent: :delete_all
  has_many :teams, through: :team_memberships
  has_many :notifications, dependent: :delete_all

  enum :role, ROLES.index_by(&:itself), default: "customer", validate: true

  normalizes :email, with: ->(email) { email.strip.downcase }
  # Dies once a password is set (the salt changes), if the address it was
  # mailed to is corrected, or when a newer invitation is sent (invited_at).
  generates_token_for :invitation, expires_in: 7.days do
    [ password_salt&.last(10), email, invited_at ]
  end

  # Emails are unique app-wide; inside a demo sandbox they carry its suffix, so
  # visitors cannot claim real addresses (or each other's).
  before_validation :tag_sandbox_email, if: :will_save_change_to_email?

  before_create { self.avatar_color ||= AVATAR_COLORS.sample }
  # Any later password (accepting, or a reset) is the invitee's own.
  before_update -> { self.invitation_accepted_at ||= Time.current },
                if: -> { invited_at? && will_save_change_to_password_digest? }
  after_update :end_sessions, if: -> { saved_change_to_active? && !active? }
  # Open sockets were authorized for the old role or a session that is gone.
  after_commit :disconnect_cable, on: :update, if: -> { saved_change_to_active? || saved_change_to_role? }
  # Requester name and email are part of their tickets' search documents.
  after_update -> { Ticket.refresh_search_vectors(Ticket.where(requester_id: id).ids) },
               if: -> { saved_change_to_name? || saved_change_to_email? }

  validates :name, presence: true
  validates :email, presence: true, uniqueness: true,
                    format: { with: URI::MailTo::EMAIL_REGEXP, allow_blank: true }
  validates :password, length: { minimum: 8 }, allow_nil: true
  validate :organization_keeps_an_admin, on: :update

  def staff?
    STAFF_ROLES.include?(role)
  end

  # Invited by email and has not chosen a password yet.
  def invitation_pending?
    invited_at? && !invitation_accepted_at?
  end

  # The demo template organization is only ever cloned, never signed in to.
  def may_sign_in?
    active? && !organization.template?
  end

  def lead_or_admin?
    lead? || admin?
  end

  # What @mentions match: the email's local part, less a demo sandbox's suffix.
  def handle
    email.split("@").first.sub(/\+sb[0-9a-f]{6}\z/, "")
  end

  # The role matrix, as booleans the SPA can switch features on.
  def abilities
    {
      manage_settings: admin?,
      view_settings: lead_or_admin?,
      publish_kb: lead_or_admin?,
      view_org_analytics: lead_or_admin?,
      bulk_assign_any: lead_or_admin?,
      manage_shared_views: lead_or_admin?
    }
  end

  # Closes this user's ActionCable connections. Clients reconnect, and the
  # connection and channels authorize again with the current session and role.
  def disconnect_cable
    ActionCable.server.remote_connections.where(current_user: self).disconnect
  end

  private
    def tag_sandbox_email
      suffix = organization&.sandbox_email_suffix
      local, domain = email.to_s.split("@", 2)
      return if suffix.nil? || domain.blank? || local.end_with?(suffix)

      self.email = "#{local}#{suffix}@#{domain}"
    end

    def organization_keeps_an_admin
      return unless role_in_database == "admin" && active_in_database
      return if admin? && active?

      # Locking the organization stops two admins from demoting each other at once.
      Organization.lock.find(organization_id)
      return if User.admin.where(organization_id: organization_id, active: true).where.not(id: id).exists?

      errors.add(:base, "Organization needs at least one admin")
    end

    def end_sessions
      sessions.delete_all
    end
end
