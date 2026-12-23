import { MessageSquareText, Plus } from 'lucide-react'
import { useState } from 'react'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useMe } from '@/features/auth/useMe'
import { keys } from '@/lib/keys'
import { useCannedResponses, useWrite, type CannedResponse } from './api'
import { Check, ConfirmDialog, Field, FormDialog, Loaded, SectionHeader } from './ui'

const PLACEHOLDERS =
  'Placeholders: {{requester.name}}, {{requester.first_name}}, {{ticket.number}}, {{agent.name}}, {{organization.name}}.'

export function CannedSection() {
  // The role matrix gives these to leads as well as admins.
  const canEdit = useMe().can('manage_shared_views')
  const responses = useCannedResponses()
  const [editing, setEditing] = useState<CannedResponse | 'new'>()
  const [deleting, setDeleting] = useState<CannedResponse>()
  const remove = useWrite(keys.cannedResponses())

  return (
    <>
      <SectionHeader
        title="Canned responses"
        description="Saved replies agents can drop into a ticket."
        action={
          <Button disabled={!canEdit} onClick={() => setEditing('new')}>
            <Plus aria-hidden /> New response
          </Button>
        }
      />
      <Loaded query={responses}>
        {(data) =>
          data.canned_responses.length === 0 ? (
            <EmptyState icon={MessageSquareText} title="No canned responses yet" />
          ) : (
            <ul className="divide-y rounded-lg border">
              {data.canned_responses.map((response) => (
                <li key={response.id} className="flex items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-medium">{response.title}</h2>
                    <p className="truncate text-sm text-muted-foreground">
                      {response.shared ? 'Shared' : 'Only you'} · {response.body}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={`Edit ${response.title}`}
                    disabled={!canEdit}
                    onClick={() => setEditing(response)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete ${response.title}`}
                    disabled={!canEdit}
                    onClick={() => {
                      remove.reset()
                      setDeleting(response)
                    }}
                  >
                    Delete
                  </Button>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {editing && (
        <ResponseDialog
          response={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(undefined)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.title}?`}
          description="Agents will no longer be able to insert it."
          confirm="Delete"
          pending={remove.isPending}
          error={remove.error}
          onClose={() => setDeleting(undefined)}
          onConfirm={() =>
            remove.mutate(
              { method: 'DELETE', path: `/canned_responses/${deleting.id}` },
              { onSuccess: () => setDeleting(undefined) },
            )
          }
        />
      )}
    </>
  )
}

function ResponseDialog({
  response,
  onClose,
}: {
  response: CannedResponse | undefined
  onClose: () => void
}) {
  const save = useWrite(keys.cannedResponses())
  const [title, setTitle] = useState(response?.title ?? '')
  const [body, setBody] = useState(response?.body ?? '')
  const [shared, setShared] = useState(response?.shared ?? true)

  return (
    <FormDialog
      title={response ? `Edit ${response.title}` : 'New response'}
      submit="Save"
      pending={save.isPending}
      error={save.error}
      onClose={onClose}
      onSubmit={() =>
        save.mutate(
          {
            method: response ? 'PATCH' : 'POST',
            path: response ? `/canned_responses/${response.id}` : '/canned_responses',
            json: { title, body, shared },
          },
          { onSuccess: onClose },
        )
      }
    >
      <Field label="Title">
        {(props) => <Input {...props} value={title} onChange={(e) => setTitle(e.target.value)} />}
      </Field>
      <Field label="Body" hint={PLACEHOLDERS}>
        {(props) => (
          <Textarea {...props} rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
        )}
      </Field>
      <Check checked={shared} onChange={(e) => setShared(e.target.checked)}>
        Shared with all staff
      </Check>
    </FormDialog>
  )
}
