json.extract! user, :id, :name, :email, :role, :active, :avatar_color, :title, :handle
json.invitation_pending user.invitation_pending? if Current.user.lead_or_admin?
