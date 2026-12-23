import { Plus, Users } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { UserAvatar } from '@/components/UserAvatar'
import { useMe } from '@/features/auth/useMe'
import { keys } from '@/lib/keys'
import type { Role, User } from '@/lib/types'
import {
  ROLES,
  useUsers,
  useWrite,
  useCanManage,
} from './api'
import { label } from './format'
import {
  ConfirmDialog,
  ErrorMessage,
  Field,
  FormDialog,
  Loaded,
  NativeSelect,
  SectionHeader,
} from './ui'

export function UsersSection() {
  const canManage = useCanManage()
  const users = useUsers()
  const [inviting, setInviting] = useState(false)

  return (
    <>
      <SectionHeader
        title="Users"
        description="Everyone who can sign in, staff and customers."
        action={
          <Button disabled={!canManage} onClick={() => setInviting(true)}>
            <Plus aria-hidden /> Invite user
          </Button>
        }
      />
      <Loaded query={users}>{(data) => <UserList users={data.users} />}</Loaded>
      {inviting && <InviteDialog onClose={() => setInviting(false)} />}
    </>
  )
}

function UserList({ users }: { users: User[] }) {
  const canManage = useCanManage()
  const { me } = useMe()
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const [deactivating, setDeactivating] = useState<User>()
  const [demoting, setDemoting] = useState<{ user: User; role: Role }>()
  // Teams list their members.
  const write = useWrite(keys.users(), keys.teams(), keys.me())
  const deactivate = useWrite(keys.users(), keys.teams())
  const needle = search.trim().toLowerCase()
  const shown = users.filter(
    (user) =>
      (!role || user.role === role) &&
      (!needle || `${user.name} ${user.email}`.toLowerCase().includes(needle)),
  )
  const update = (user: User, json: object) =>
    write.mutate(
      { method: 'PATCH', path: `/users/${user.id}`, json },
      {
        onSuccess: () => toast.success(`${user.name} updated`),
        onSettled: () => setDemoting(undefined),
      },
    )
  // Taking access away asks first. ROLES runs from least to most.
  const changeRole = (user: User, next: Role) => {
    if (ROLES.indexOf(next) < ROLES.indexOf(user.role)) setDemoting({ user, role: next })
    else update(user, { role: next })
  }

  return (
    <>
      <div className="flex flex-wrap gap-3">
        <Input
          type="search"
          aria-label="Search users"
          placeholder="Search name or email…"
          className="min-w-56 flex-1"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <NativeSelect
          aria-label="Filter by role"
          value={role}
          onChange={(e) => setRole(e.target.value)}
        >
          <option value="">All roles</option>
          {ROLES.map((each) => (
            <option key={each} value={each}>
              {label(each)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <ErrorMessage error={write.error} />
      {shown.length === 0 ? (
        <EmptyState icon={Users} title="No users match" />
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((user) => {
                // Changing your own access would sign you out of this screen.
                const locked = !canManage || user.id === me?.user.id
                return (
                  <TableRow key={user.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <UserAvatar name={user.name} color={user.avatar_color} />
                        <div>
                          <p className="font-medium">{user.name}</p>
                          <p className="text-xs text-muted-foreground">{user.email}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <NativeSelect
                        aria-label={`Role for ${user.name}`}
                        disabled={locked || write.isPending}
                        value={user.role}
                        onChange={(e) => changeRole(user, e.target.value as Role)}
                      >
                        {ROLES.map((each) => (
                          <option key={each} value={each}>
                            {label(each)}
                          </option>
                        ))}
                      </NativeSelect>
                    </TableCell>
                    <TableCell className={user.active ? '' : 'text-muted-foreground'}>
                      {user.active ? 'Active' : 'Deactivated'}
                    </TableCell>
                    <TableCell className="text-right">
                      {user.active ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Deactivate ${user.name}`}
                          disabled={locked}
                          onClick={() => {
                            deactivate.reset()
                            setDeactivating(user)
                          }}
                        >
                          Deactivate
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Reactivate ${user.name}`}
                          disabled={locked || write.isPending}
                          onClick={() => update(user, { active: true })}
                        >
                          Reactivate
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
      {demoting && (
        <ConfirmDialog
          title={`Change ${demoting.user.name} to ${label(demoting.role)}?`}
          description={`They lose what the ${label(demoting.user.role)} role allows.`}
          confirm="Change role"
          pending={write.isPending}
          error={null}
          onClose={() => setDemoting(undefined)}
          onConfirm={() => update(demoting.user, { role: demoting.role })}
        />
      )}
      {deactivating && (
        <ConfirmDialog
          title={`Deactivate ${deactivating.name}?`}
          description="They are signed out and can no longer sign in. Their tickets stay."
          confirm="Deactivate"
          pending={deactivate.isPending}
          error={deactivate.error}
          onClose={() => setDeactivating(undefined)}
          onConfirm={() =>
            deactivate.mutate(
              { method: 'PATCH', path: `/users/${deactivating.id}/deactivate`, json: {} },
              { onSuccess: () => setDeactivating(undefined) },
            )
          }
        />
      )}
    </>
  )
}

function temporaryPassword() {
  // 64 characters, so every byte maps to one without bias.
  const alphabet = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789-_.!+=*?'
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => alphabet[n % 64]).join('')
}

function InviteDialog({ onClose }: { onClose: () => void }) {
  const invite = useWrite<{ user: User }>(keys.users())
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [title, setTitle] = useState('')
  const [role, setRole] = useState<Role>('agent')
  const [password] = useState(temporaryPassword)

  if (invite.data) {
    const { user } = invite.data
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{user.name} can now sign in</DialogTitle>
            <DialogDescription>
              Share these details with them now. The password is not shown again, and no email is
              sent.
            </DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-muted-foreground">Email</dt>
            <dd className="font-mono break-all select-all">{user.email}</dd>
            <dt className="text-muted-foreground">Temporary password</dt>
            <dd className="font-mono break-all select-all">{password}</dd>
          </dl>
          <DialogFooter>
            <Button onClick={onClose}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <FormDialog
      title="Invite user"
      description="They get a temporary password, shown to you on the next step."
      submit="Send invite"
      pending={invite.isPending}
      error={invite.error}
      onClose={onClose}
      onSubmit={() =>
        invite.mutate({
          method: 'POST',
          path: '/users',
          json: { name, email, role, title: title.trim() || null, password },
        })
      }
    >
      <Field label="Name">
        {(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="Email">
        {(props) => (
          <Input {...props} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        )}
      </Field>
      <Field label="Job title" hint="Optional.">
        {(props) => <Input {...props} value={title} onChange={(e) => setTitle(e.target.value)} />}
      </Field>
      <Field label="Role">
        {(props) => (
          <NativeSelect
            {...props}
            className="w-full"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
          >
            {ROLES.map((each) => (
              <option key={each} value={each}>
                {label(each)}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
    </FormDialog>
  )
}
