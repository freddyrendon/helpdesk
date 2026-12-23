import { Plus, Users } from 'lucide-react'
import { useState } from 'react'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Loading } from '@/features/portal/states'
import { keys } from '@/lib/keys'
import {
  useTeams,
  useUsers,
  useWrite,
  type Team,
  useCanManage,
} from './api'
import {
  Check,
  ConfirmDialog,
  ErrorMessage,
  Field,
  FormDialog,
  Loaded,
  SectionHeader,
} from './ui'

export function TeamsSection() {
  const canManage = useCanManage()
  const teams = useTeams()
  /** `'new'` for one that does not exist yet. */
  const [editing, setEditing] = useState<Team | 'new'>()
  const [deleting, setDeleting] = useState<Team>()
  const remove = useWrite(keys.teams(), keys.automationRules())

  return (
    <>
      <SectionHeader
        title="Teams"
        description="Groups that tickets are assigned to."
        action={
          <Button disabled={!canManage} onClick={() => setEditing('new')}>
            <Plus aria-hidden /> New team
          </Button>
        }
      />
      <Loaded query={teams}>
        {(data) =>
          data.teams.length === 0 ? (
            <EmptyState icon={Users} title="No teams yet" />
          ) : (
            <ul className="divide-y rounded-lg border">
              {data.teams.map((team) => (
                <li key={team.id} className="flex flex-wrap items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-medium">{team.name}</h2>
                    <p className="text-sm text-muted-foreground">
                      {team.description && `${team.description} · `}
                      {team.members.map((member) => member.name).join(', ') || 'No members'}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={`Edit ${team.name}`}
                    disabled={!canManage}
                    onClick={() => setEditing(team)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete ${team.name}`}
                    disabled={!canManage}
                    onClick={() => {
                      remove.reset()
                      setDeleting(team)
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
        <TeamDialog
          team={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(undefined)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          description="Its tickets stay, with no team."
          confirm="Delete"
          pending={remove.isPending}
          error={remove.error}
          onClose={() => setDeleting(undefined)}
          onConfirm={() =>
            remove.mutate(
              { method: 'DELETE', path: `/teams/${deleting.id}` },
              { onSuccess: () => setDeleting(undefined) },
            )
          }
        />
      )}
    </>
  )
}

function TeamDialog({ team, onClose }: { team: Team | undefined; onClose: () => void }) {
  const save = useWrite(keys.teams())
  const users = useUsers()
  const [name, setName] = useState(team?.name ?? '')
  const [description, setDescription] = useState(team?.description ?? '')
  const [members, setMembers] = useState(() => team?.members.map((member) => member.id) ?? [])
  // Active staff, plus whoever is already on the team.
  const candidates = users.data?.users.filter(
    (user) => (user.active && user.role !== 'customer') || team?.members.some((m) => m.id === user.id),
  )

  return (
    <FormDialog
      title={team ? `Edit ${team.name}` : 'New team'}
      submit="Save"
      pending={save.isPending}
      error={save.error}
      onClose={onClose}
      onSubmit={() =>
        save.mutate(
          {
            method: team ? 'PATCH' : 'POST',
            path: team ? `/teams/${team.id}` : '/teams',
            json: { name, description, member_ids: members },
          },
          { onSuccess: onClose },
        )
      }
    >
      <Field label="Name">
        {(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="Description">
        {(props) => (
          <Input {...props} value={description} onChange={(e) => setDescription(e.target.value)} />
        )}
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Members</legend>
        {candidates ? (
          <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border p-2">
            {candidates.map((user) => (
              <Check
                key={user.id}
                checked={members.includes(user.id)}
                onChange={(e) =>
                  setMembers(
                    e.target.checked
                      ? [...members, user.id]
                      : members.filter((id) => id !== user.id),
                  )
                }
              >
                {user.name}
              </Check>
            ))}
          </div>
        ) : users.isError ? (
          <ErrorMessage error={users.error} />
        ) : (
          <Loading rows={2} />
        )}
      </fieldset>
    </FormDialog>
  )
}
