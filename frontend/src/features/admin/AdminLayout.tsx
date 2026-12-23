import { NavLink, useParams } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { Page } from '@/features/portal/states'
import { cn } from '@/lib/utils'
import { useCanManage } from './api'
import { AuditSection } from './AuditSection'
import { AutomationsSection } from './AutomationsSection'
import { BusinessHoursSection } from './BusinessHoursSection'
import { CannedSection } from './CannedSection'
import { CategoriesTagsSection } from './CategoriesTagsSection'
import { OrganizationSection } from './OrganizationSection'
import { OutboxSection } from './OutboxSection'
import { SlaSection } from './SlaSection'
import { TeamsSection } from './TeamsSection'
import { UsersSection } from './UsersSection'

const SECTIONS = [
  { path: 'organization', label: 'Organization', Section: OrganizationSection },
  { path: 'users', label: 'Users', Section: UsersSection },
  { path: 'teams', label: 'Teams', Section: TeamsSection },
  { path: 'sla', label: 'SLA policies', Section: SlaSection },
  { path: 'business-hours', label: 'Business hours', Section: BusinessHoursSection },
  { path: 'categories', label: 'Categories & tags', Section: CategoriesTagsSection },
  // Leads write shared responses too.
  { path: 'canned', label: 'Canned responses', Section: CannedSection, noBanner: true },
  { path: 'automations', label: 'Automations', Section: AutomationsSection },
  // Nothing to edit on these two, so nothing to explain.
  { path: 'audit', label: 'Audit log', Section: AuditSection, noBanner: true },
  { path: 'outbox', label: 'Outbox', Section: OutboxSection, noBanner: true },
]

export function AdminLayout() {
  const { section } = useParams()
  const canManage = useCanManage()
  const current = SECTIONS.find((each) => each.path === section)

  return (
    <div className="flex flex-col lg:flex-row">
      <nav
        aria-label="Settings sections"
        className="flex shrink-0 gap-1 overflow-x-auto border-b p-2 lg:w-48 lg:flex-col lg:border-r lg:border-b-0 lg:py-8"
      >
        {SECTIONS.map(({ path, label }) => (
          <NavLink
            key={path}
            to={`/app/admin/${path}`}
            className={({ isActive }) =>
              cn(
                'rounded-md px-3 py-1.5 text-sm whitespace-nowrap outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
                isActive && 'bg-muted font-medium',
              )
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="min-w-0 flex-1">
        <Page className="max-w-5xl">
          {!current ? (
            <EmptyState title="Page not found" description="There is no such settings screen." />
          ) : (
            <>
              {!canManage && !current.noBanner && (
                <p
                  role="note"
                  aria-label="Read only"
                  className="rounded-lg border bg-muted/50 px-3 py-2 text-sm"
                >
                  View only — admins can change settings
                </p>
              )}
              <current.Section key={current.path} />
            </>
          )}
        </Page>
      </div>
    </div>
  )
}
