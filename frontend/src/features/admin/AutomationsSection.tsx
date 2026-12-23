import { ArrowDown, ArrowUp, GripVertical, Plus, Workflow } from 'lucide-react'
import { useState } from 'react'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { keys } from '@/lib/keys'
import {
  useAutomationRules,
  useWrite,
  type AutomationRule,
  useCanManage,
} from './api'
import { TRIGGER_LABELS } from './automation'
import { RuleEditor } from './RuleEditor'
import {
  Check,
  ConfirmDialog,
  ErrorMessage,
  Loaded,
  SectionHeader,
} from './ui'

export function AutomationsSection() {
  const canManage = useCanManage()
  const rules = useAutomationRules()
  const [editing, setEditing] = useState<AutomationRule | 'new'>()

  return (
    <>
      <SectionHeader
        title="Automations"
        description="Rules run from top to bottom; each sees what the ones above changed."
        action={
          <Button disabled={!canManage} onClick={() => setEditing('new')}>
            <Plus aria-hidden /> New rule
          </Button>
        }
      />
      {editing && (
        <RuleEditor
          key={editing === 'new' ? 'new' : editing.id}
          rule={editing === 'new' ? undefined : editing}
          readOnly={!canManage}
          onClose={() => setEditing(undefined)}
        />
      )}
      <Loaded query={rules}>
        {(data) => <RuleList rules={data.automation_rules} onEdit={setEditing} />}
      </Loaded>
    </>
  )
}

function RuleList({
  rules,
  onEdit,
}: {
  rules: AutomationRule[]
  onEdit: (rule: AutomationRule) => void
}) {
  const canManage = useCanManage()
  const write = useWrite(keys.automationRules())
  const remove = useWrite(keys.automationRules())
  const [dragged, setDragged] = useState<number>()
  const [deleting, setDeleting] = useState<AutomationRule>()

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= rules.length) return
    const ids = rules.map((rule) => rule.id)
    ids.splice(to, 0, ...ids.splice(from, 1))
    write.mutate({ method: 'PATCH', path: '/automation_rules/reorder', json: { ids } })
  }

  if (rules.length === 0) {
    return (
      <EmptyState
        icon={Workflow}
        title="No rules yet"
        description="Rules route and label tickets for you."
      />
    )
  }

  return (
    <>
      <ErrorMessage error={write.error} />
      <ol className="divide-y rounded-lg border">
        {rules.map((rule, index) => (
          <li
            key={rule.id}
            draggable={canManage && !write.isPending}
            onDragStart={(e) => {
              // Firefox does not start a drag that carries no data.
              e.dataTransfer.setData('text/plain', String(rule.id))
              e.dataTransfer.effectAllowed = 'move'
              setDragged(index)
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (dragged !== undefined) move(dragged, index)
              setDragged(undefined)
            }}
            onDragEnd={() => setDragged(undefined)}
            className="flex flex-wrap items-center gap-3 p-3"
          >
            {canManage && (
              <GripVertical aria-hidden className="size-4 cursor-grab text-muted-foreground" />
            )}
            <div className="min-w-0 flex-1">
              <h2 className="font-medium">{rule.name}</h2>
              <p className="text-sm text-muted-foreground">{TRIGGER_LABELS[rule.trigger]}</p>
            </div>
            <Check
              aria-label={`${rule.name} is active`}
              disabled={!canManage || write.isPending}
              checked={rule.active}
              onChange={(e) =>
                write.mutate({
                  method: 'PATCH',
                  path: `/automation_rules/${rule.id}`,
                  json: { active: e.target.checked },
                })
              }
            >
              Active
            </Check>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Move ${rule.name} up`}
              disabled={!canManage || write.isPending || index === 0}
              onClick={() => move(index, index - 1)}
            >
              <ArrowUp aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Move ${rule.name} down`}
              disabled={!canManage || write.isPending || index === rules.length - 1}
              onClick={() => move(index, index + 1)}
            >
              <ArrowDown aria-hidden />
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-label={`${canManage ? 'Edit' : 'View'} ${rule.name}`}
              onClick={() => onEdit(rule)}
            >
              {canManage ? 'Edit' : 'View'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Delete ${rule.name}`}
              disabled={!canManage}
              onClick={() => {
                remove.reset()
                setDeleting(rule)
              }}
            >
              Delete
            </Button>
          </li>
        ))}
      </ol>
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          description="It stops running. Tickets it already changed stay as they are."
          confirm="Delete"
          pending={remove.isPending}
          error={remove.error}
          onClose={() => setDeleting(undefined)}
          onConfirm={() =>
            remove.mutate(
              { method: 'DELETE', path: `/automation_rules/${deleting.id}` },
              { onSuccess: () => setDeleting(undefined) },
            )
          }
        />
      )}
    </>
  )
}
