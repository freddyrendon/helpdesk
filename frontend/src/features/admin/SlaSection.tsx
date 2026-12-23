import { Timer } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { keys } from '@/lib/keys'
import {
  useSlaPolicies,
  useWrite,
  type SlaPolicy,
  useCanManage,
} from './api'
import { formatDuration, label, parseDuration } from './format'
import { Editable, ErrorMessage, Field, Loaded, SectionHeader } from './ui'

const UNREADABLE = 'Enter a time like 4h or 1h 30m.'

export function SlaSection() {
  const policies = useSlaPolicies()

  return (
    <>
      <SectionHeader
        title="SLA policies"
        description="Targets by priority, counted in business hours only. Write them like 4h or 1h 30m."
      />
      <Loaded query={policies}>
        {(data) =>
          data.sla_policies.length === 0 ? (
            <EmptyState icon={Timer} title="No SLA policies" />
          ) : (
            <div className="space-y-3">
              {data.sla_policies.map((policy) => (
                <PolicyRow key={policy.id} policy={policy} />
              ))}
            </div>
          )
        }
      </Loaded>
    </>
  )
}

function PolicyRow({ policy }: { policy: SlaPolicy }) {
  const canManage = useCanManage()
  const save = useWrite(keys.slaPolicies())
  const [first, setFirst] = useState(formatDuration(policy.first_response_minutes))
  const [resolution, setResolution] = useState(formatDuration(policy.resolution_minutes))
  const [submitted, setSubmitted] = useState(false)
  const name = label(policy.priority)
  const minutes = { first: parseDuration(first), resolution: parseDuration(resolution) }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (minutes.first === null || minutes.resolution === null) return

    save.mutate(
      {
        method: 'PATCH',
        path: `/sla_policies/${policy.id}`,
        json: {
          first_response_minutes: minutes.first,
          resolution_minutes: minutes.resolution,
        },
      },
      { onSuccess: () => toast.success(`${name} targets saved`) },
    )
  }

  return (
    <form noValidate onSubmit={submit} aria-label={`${name} priority`} className="rounded-lg border p-3">
      <Editable when={canManage} className="space-y-2">
        <div className="flex flex-wrap items-start gap-3">
          <h2 className="w-20 pt-6 font-medium">{name}</h2>
          <Field
            label={`${name} first response`}
            error={submitted && minutes.first === null ? UNREADABLE : undefined}
          >
            {(props) => <Input {...props} value={first} onChange={(e) => setFirst(e.target.value)} />}
          </Field>
          <Field
            label={`${name} resolution`}
            error={submitted && minutes.resolution === null ? UNREADABLE : undefined}
          >
            {(props) => (
              <Input {...props} value={resolution} onChange={(e) => setResolution(e.target.value)} />
            )}
          </Field>
          <Button
            type="submit"
            variant="outline"
            className="mt-6"
            aria-label={`Save ${name}`}
            disabled={save.isPending}
          >
            Save
          </Button>
        </div>
        <ErrorMessage error={save.error} />
      </Editable>
    </form>
  )
}
