import type { Role } from '@/lib/types'

export interface Persona {
  role: Role
  label: string
  name: string
  /** What the visitor will see from this seat. */
  blurb: string
  color: string
}

export const PERSONAS: Persona[] = [
  {
    role: 'admin',
    label: 'Admin',
    name: 'Alex Morgan',
    blurb: 'Configure teams, SLA policies and automations, and read the audit log.',
    color: '#4f46e5',
  },
  {
    role: 'lead',
    label: 'Lead',
    name: 'Priya Shah',
    blurb: 'Watch SLA risk and team analytics, reassign in bulk, publish help articles.',
    color: '#0e7490',
  },
  {
    role: 'agent',
    label: 'Agent',
    name: 'Dana Kim',
    blurb: 'Work a live queue: reply, leave internal notes, beat the SLA clock.',
    color: '#b45309',
  },
  {
    role: 'customer',
    label: 'Customer',
    name: 'Maria Lopez',
    blurb: 'Use the Acme Cloud help center: search articles and follow your tickets.',
    color: '#be185d',
  },
]
