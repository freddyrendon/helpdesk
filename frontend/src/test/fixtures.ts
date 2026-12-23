import type { Me, Role } from '@/lib/types'

export const PERSONA_NAMES: Record<Role, string> = {
  admin: 'Alex Morgan',
  lead: 'Priya Shah',
  agent: 'Dana Kim',
  customer: 'Maria Lopez',
}

const IDS: Record<Role, number> = { admin: 1, lead: 2, agent: 3, customer: 4 }

export function meFor(role: Role, { sandbox = true } = {}): Me {
  const manager = role === 'admin' || role === 'lead'
  return {
    user: {
      id: IDS[role],
      name: PERSONA_NAMES[role],
      email: `${role}@acme.test`,
      role,
      active: true,
      avatar_color: '#2563eb',
      title: null,
    },
    organization: {
      id: 9,
      name: 'Acme Cloud',
      slug: 'acme-cloud',
      brand_color: null,
      time_zone: 'America/Chicago',
      sandbox,
    },
    abilities: {
      manage_settings: role === 'admin',
      view_settings: manager,
      publish_kb: manager,
      view_org_analytics: manager,
      bulk_assign_any: manager,
      manage_shared_views: manager,
    },
  }
}
