/** TypeScript mirrors of the API's JSON shapes. Feature tasks extend this file. */

export type Role = 'customer' | 'agent' | 'lead' | 'admin'

export interface User {
  id: number
  name: string
  email: string
  role: Role
  active: boolean
  avatar_color: string | null
  title: string | null
}

export interface Organization {
  id: number
  name: string
  slug: string
  brand_color: string | null
  time_zone: string
  /** A visitor's private demo copy, where the persona can be switched. */
  sandbox: boolean
}

/** Booleans derived server-side from the role matrix. */
export interface Abilities {
  manage_settings: boolean
  view_settings: boolean
  publish_kb: boolean
  view_org_analytics: boolean
  bulk_assign_any: boolean
  manage_shared_views: boolean
}

/** `GET /api/v1/me` */
export interface Me {
  user: User
  organization: Organization
  abilities: Abilities
}

/** `GET /api/v1/config` */
export interface AppConfig {
  ai_enabled: boolean
  demo_enabled: boolean
}

/** Body of a non-2xx API response. */
export interface ApiErrorBody {
  error?: string
  errors?: string[]
}
