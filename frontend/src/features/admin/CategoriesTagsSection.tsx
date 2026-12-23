import { Tags } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { keys } from '@/lib/keys'
import {
  useCategories,
  useTags,
  useWrite,
  type Category,
  useCanManage,
} from './api'
import {
  ConfirmDialog,
  Editable,
  ErrorMessage,
  Field,
  FormDialog,
  Loaded,
  SectionHeader,
} from './ui'

const NEW_COLOR = '#2563eb'
type Item = { id: number; name: string; color?: string }

export function CategoriesTagsSection() {
  const categories = useCategories()
  const tags = useTags()

  return (
    <>
      <SectionHeader title="Categories & tags" description="How tickets are sorted." />
      <section aria-labelledby="categories-heading" className="space-y-3">
        <h2 id="categories-heading" className="font-medium">
          Categories
        </h2>
        <Loaded query={categories}>
          {(data) => (
            <ItemList
              noun="category"
              path="/categories"
              queryKey={keys.categories()}
              items={data.categories}
              nextPosition={Math.max(-1, ...data.categories.map((c: Category) => c.position)) + 1}
              warning="Its tickets stay, with no category."
            />
          )}
        </Loaded>
      </section>
      <section aria-labelledby="tags-heading" className="space-y-3">
        <h2 id="tags-heading" className="font-medium">
          Tags
        </h2>
        <Loaded query={tags}>
          {(data) => (
            <ItemList
              noun="tag"
              path="/tags"
              queryKey={keys.tags()}
              items={data.tags}
              warning="It is removed from every ticket."
            />
          )}
        </Loaded>
      </section>
    </>
  )
}

/** Categories have a color and a position; tags only a name. */
function ItemList({
  noun,
  path,
  queryKey,
  items,
  nextPosition,
  warning,
}: {
  noun: 'category' | 'tag'
  path: string
  queryKey: readonly unknown[]
  items: Item[]
  nextPosition?: number
  warning: string
}) {
  const canManage = useCanManage()
  const colored = noun === 'category'
  const create = useWrite(queryKey)
  const remove = useWrite(queryKey, keys.automationRules())
  const [name, setName] = useState('')
  const [color, setColor] = useState(NEW_COLOR)
  const [editing, setEditing] = useState<Item>()
  const [deleting, setDeleting] = useState<Item>()

  const add = (event: FormEvent) => {
    event.preventDefault()
    create.mutate(
      {
        method: 'POST',
        path,
        json: colored ? { name, color, position: nextPosition } : { name },
      },
      { onSuccess: () => setName('') },
    )
  }

  return (
    <>
      {items.length === 0 ? (
        <EmptyState icon={Tags} title={`No ${colored ? 'categories' : 'tags'} yet`} />
      ) : (
        <ul className="divide-y rounded-lg border">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 px-3 py-2">
              {item.color && (
                <span
                  aria-hidden
                  className="size-3 rounded-full"
                  style={{ background: item.color }}
                />
              )}
              <span className="min-w-0 flex-1 truncate text-sm">{item.name}</span>
              <Button
                variant="outline"
                size="sm"
                aria-label={`Edit ${item.name}`}
                disabled={!canManage}
                onClick={() => setEditing(item)}
              >
                Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Delete ${item.name}`}
                disabled={!canManage}
                onClick={() => {
                  remove.reset()
                  setDeleting(item)
                }}
              >
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form noValidate onSubmit={add}>
        <Editable when={canManage} className="space-y-2">
          <div className="flex flex-wrap items-end gap-2">
            <Field label={`New ${noun}`}>
              {(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} />}
            </Field>
            {colored && <ColorInput value={color} onChange={setColor} />}
            <Button type="submit" variant="outline" disabled={create.isPending}>
              Add {noun}
            </Button>
          </div>
          <ErrorMessage error={create.error} />
        </Editable>
      </form>
      {editing && (
        <EditDialog
          item={editing}
          path={`${path}/${editing.id}`}
          queryKey={queryKey}
          onClose={() => setEditing(undefined)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          description={warning}
          confirm="Delete"
          pending={remove.isPending}
          error={remove.error}
          onClose={() => setDeleting(undefined)}
          onConfirm={() =>
            remove.mutate(
              { method: 'DELETE', path: `${path}/${deleting.id}` },
              { onSuccess: () => setDeleting(undefined) },
            )
          }
        />
      )}
    </>
  )
}

function ColorInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <input
      type="color"
      aria-label="Color"
      className="h-8 w-12 rounded-lg border border-input bg-background disabled:opacity-50"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

function EditDialog({
  item,
  path,
  queryKey,
  onClose,
}: {
  item: Item
  path: string
  queryKey: readonly unknown[]
  onClose: () => void
}) {
  const save = useWrite(queryKey)
  const [name, setName] = useState(item.name)
  const [color, setColor] = useState(item.color)

  return (
    <FormDialog
      title={`Edit ${item.name}`}
      submit="Save"
      pending={save.isPending}
      error={save.error}
      onClose={onClose}
      onSubmit={() =>
        save.mutate(
          { method: 'PATCH', path, json: color ? { name, color } : { name } },
          { onSuccess: onClose },
        )
      }
    >
      <Field label="Name">
        {(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      {color && <ColorInput value={color} onChange={setColor} />}
    </FormDialog>
  )
}
