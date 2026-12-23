import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { keys } from '@/lib/keys'
import {
  useOrganization,
  useWrite,
  type OrganizationSettings,
  useCanManage,
} from './api'
import {
  Editable,
  ErrorMessage,
  Field,
  Loaded,
  NativeSelect,
  SectionHeader,
} from './ui'

export function OrganizationSection() {
  const organization = useOrganization()

  return (
    <>
      <SectionHeader title="Organization" description="How your help desk introduces itself." />
      <Loaded query={organization}>
        {(data) => <OrganizationForm organization={data.organization} />}
      </Loaded>
    </>
  )
}

function OrganizationForm({ organization }: { organization: OrganizationSettings }) {
  const canManage = useCanManage()
  const save = useWrite(keys.organization(), keys.me(), ['portal'])
  const [name, setName] = useState(organization.name)
  const [color, setColor] = useState(organization.brand_color ?? '')
  const [zone, setZone] = useState(organization.time_zone)
  const zones = [...new Set([organization.time_zone, 'UTC', ...Intl.supportedValuesOf('timeZone')])]

  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate(
      {
        method: 'PATCH',
        path: '/organization',
        json: { name, brand_color: color.trim() || null, time_zone: zone },
      },
      { onSuccess: () => toast.success('Organization saved') },
    )
  }

  return (
    <form noValidate onSubmit={submit}>
      <Editable when={canManage} className="max-w-md">
        <Field label="Name">
          {(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label="Brand color" hint="A hex color like #2563eb, used on your customer portal.">
          {(props) => (
            <div className="flex gap-2">
              <input
                type="color"
                aria-label="Pick brand color"
                className="h-8 w-12 rounded-lg border border-input bg-background disabled:opacity-50"
                value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#000000'}
                onChange={(e) => setColor(e.target.value)}
              />
              <Input {...props} value={color} onChange={(e) => setColor(e.target.value)} />
            </div>
          )}
        </Field>
        <Field label="Time zone" hint="Business hours are read in this time zone.">
          {(props) => (
            <NativeSelect
              {...props}
              className="w-full"
              value={zone}
              onChange={(e) => setZone(e.target.value)}
            >
              {zones.map((each) => (
                <option key={each}>{each}</option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <ErrorMessage error={save.error} />
        <Button type="submit" disabled={save.isPending}>
          Save changes
        </Button>
      </Editable>
    </form>
  )
}
