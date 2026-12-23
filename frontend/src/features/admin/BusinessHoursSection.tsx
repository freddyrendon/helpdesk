import { Info } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { keys } from '@/lib/keys'
import {
  useOrganization,
  useWrite,
  WEEKDAYS,
  type OrganizationSettings,
  useCanManage,
} from './api'
import { Check, Editable, ErrorMessage, Loaded, SectionHeader } from './ui'

const DAY_NAMES = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
}

export function BusinessHoursSection() {
  const organization = useOrganization()

  return (
    <>
      <SectionHeader title="Business hours" description="SLA clocks only run while you are open." />
      <p className="flex gap-2 text-sm text-muted-foreground">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        Changing business hours does not recompute the due dates of existing tickets.
      </p>
      <Loaded query={organization}>
        {(data) => <HoursForm organization={data.organization} />}
      </Loaded>
    </>
  )
}

function HoursForm({ organization }: { organization: OrganizationSettings }) {
  const canManage = useCanManage()
  const save = useWrite(keys.organization())
  const [days, setDays] = useState(() =>
    WEEKDAYS.map((day) => {
      const hours = organization.business_hours[day]
      return { day, closed: !hours, opens: hours?.[0] ?? '09:00', closes: hours?.[1] ?? '17:00' }
    }),
  )
  const [problem, setProblem] = useState('')

  const change = (day: string, changes: Partial<(typeof days)[number]>) =>
    setDays(days.map((each) => (each.day === day ? { ...each, ...changes } : each)))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const backwards = days.find(
      (each) => !each.closed && !(each.opens && each.closes && each.opens < each.closes),
    )
    const found = backwards
      ? `${DAY_NAMES[backwards.day]} must close after it opens.`
      : days.every((each) => each.closed)
        ? 'Keep at least one day open.'
        : ''
    setProblem(found)
    if (found) return

    const business_hours = Object.fromEntries(
      days.map((each) => [each.day, each.closed ? null : [each.opens, each.closes]]),
    )
    save.mutate(
      { method: 'PATCH', path: '/organization', json: { business_hours } },
      { onSuccess: () => toast.success('Business hours saved') },
    )
  }

  return (
    <form noValidate onSubmit={submit}>
      <p className="mb-3 text-sm">Times are in {organization.time_zone}.</p>
      <Editable when={canManage}>
        <div className="divide-y rounded-lg border">
          {days.map(({ day, closed, opens, closes }) => (
            <div key={day} className="flex flex-wrap items-center gap-3 p-3">
              <span className="w-28 text-sm font-medium">{DAY_NAMES[day]}</span>
              <Input
                type="time"
                className="w-32"
                aria-label={`${DAY_NAMES[day]} opens`}
                disabled={closed}
                value={opens}
                onChange={(e) => change(day, { opens: e.target.value })}
              />
              <span aria-hidden>–</span>
              <Input
                type="time"
                className="w-32"
                aria-label={`${DAY_NAMES[day]} closes`}
                disabled={closed}
                value={closes}
                onChange={(e) => change(day, { closes: e.target.value })}
              />
              <Check
                checked={closed}
                aria-label={`${DAY_NAMES[day]} closed`}
                onChange={(e) => change(day, { closed: e.target.checked })}
              >
                Closed
              </Check>
            </div>
          ))}
        </div>
        <ErrorMessage error={problem || save.error} />
        <Button type="submit" disabled={save.isPending}>
          Save hours
        </Button>
      </Editable>
    </form>
  )
}
