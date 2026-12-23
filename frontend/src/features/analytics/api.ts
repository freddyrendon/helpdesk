import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { keys } from '@/lib/keys'
import type { TicketStatus } from '@/lib/types'

/** `GET /api/v1/analytics` (app/services/analytics_report.rb). Medians are wall-clock minutes. */
export interface AnalyticsReport {
  summary: {
    created: number
    solved: number
    /** Unsolved now, whatever the range. */
    backlog: number
    median_first_response_minutes: number | null
    median_resolution_minutes: number | null
    sla_attainment_pct: number | null
    csat_avg: number | null
    csat_responses: number
  }
  series: { daily: { date: string; created: number; solved: number }[] }
  backlog_by_status: { status: TicketStatus; count: number }[]
  by_agent: {
    agent: { id: number; name: string }
    assigned: number
    solved: number
    median_first_response_minutes: number | null
    csat_avg: number | null
  }[]
  /** By local weekday (0 = Sunday) and hour; empty cells are left out. */
  heatmap: { dow: number; hour: number; count: number }[]
  by_category: { category: string; count: number }[]
}

export interface AnalyticsParams {
  /** Whole days, `YYYY-MM-DD`, in the organization's time zone. */
  from: string
  to: string
  /** Leads and admins only; the API narrows agents to themselves regardless. */
  team_id?: string
}

export function useAnalytics(params: AnalyticsParams) {
  return useQuery({
    queryKey: keys.analytics(params),
    queryFn: () => api<AnalyticsReport>(`/analytics?${new URLSearchParams({ ...params })}`),
    // Keep the last figures on screen while a new range loads.
    placeholderData: keepPreviousData,
  })
}
