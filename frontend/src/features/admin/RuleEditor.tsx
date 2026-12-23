import { Plus, Trash2, X } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { keys } from '@/lib/keys'
import {
  CHANNELS,
  PRIORITIES,
  STATUSES,
  useCategories,
  useTags,
  useTeams,
  useUsers,
  useWrite,
  type ActionType,
  type AutomationRule,
  type ConditionField,
  type Operator,
  type Trigger,
} from './api'
import {
  ACTION_LABELS,
  FIELD_LABELS,
  FIELD_OPERATORS,
  isText,
  MAX_ITEMS,
  newAction,
  newCondition,
  OPERATOR_LABELS,
  problemWith,
  serializeRule,
  toDraft,
  TRIGGER_LABELS,
  type ActionDraft,
  type ConditionDraft,
  withOperator,
} from './automation'
import { label } from './format'
import { Check, Editable, ErrorMessage, Field, NativeSelect, PickerStatus } from './ui'

type Choice = { value: string; label: string }

const named = (values: readonly string[]): Choice[] =>
  values.map((value) => ({ value, label: label(value) }))

const byId = (records: { id: number; name: string }[] | undefined): Choice[] =>
  records?.map(({ id, name }) => ({ value: String(id), label: name })) ?? []

/** Keeps showing a stored choice that has since been deleted (or not loaded yet). */
function Picker({
  name,
  value,
  choices,
  onChange,
}: {
  name: string
  value: string
  choices: Choice[]
  onChange: (value: string) => void
}) {
  return (
    <NativeSelect aria-label={name} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose…</option>
      {value && !choices.some((choice) => choice.value === value) && (
        <option value={value}>Unavailable (#{value})</option>
      )}
      {choices.map((choice) => (
        <option key={choice.value} value={choice.value}>
          {choice.label}
        </option>
      ))}
    </NativeSelect>
  )
}

/** Several typed values, one chip each, so a value may hold commas. */
function ChipInput({
  name,
  values,
  text,
  onChange,
}: {
  name: string
  values: string[]
  text: string
  onChange: (changes: { value?: string; values?: string[] }) => void
}) {
  const add = () => {
    const next = text.trim()
    if (next) onChange({ value: '', values: values.includes(next) ? values : [...values, next] })
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {values.map((each) => (
        <span key={each} className="flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-sm">
          {each}
          <button
            type="button"
            aria-label={`Remove ${each}`}
            className="rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:hidden"
            onClick={() => onChange({ values: values.filter((other) => other !== each) })}
          >
            <X aria-hidden className="size-3" />
          </button>
        </span>
      ))}
      <Input
        aria-label={name}
        placeholder="Type a value, then Enter"
        className="w-56"
        value={text}
        onChange={(e) => onChange({ value: e.target.value })}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          // Enter adds the value rather than saving the rule.
          e.preventDefault()
          add()
        }}
      />
    </div>
  )
}

export function RuleEditor({
  rule,
  readOnly,
  onClose,
}: {
  rule: AutomationRule | undefined
  readOnly: boolean
  onClose: () => void
}) {
  const save = useWrite(keys.automationRules())
  const categories = useCategories()
  const teams = useTeams()
  const users = useUsers()
  const tags = useTags()
  const [draft, setDraft] = useState(() => toDraft(rule))
  const [problem, setProblem] = useState('')
  const tagList = useId()

  const conditionChoices = (field: ConditionField) =>
    field === 'category_id'
      ? byId(categories.data?.categories)
      : named(field === 'priority' ? PRIORITIES : CHANNELS)

  const actionChoices = (type: ActionType) => {
    if (type === 'set_priority') return named(PRIORITIES)
    if (type === 'set_status') return named(STATUSES)
    if (type === 'set_team') return byId(teams.data?.teams)
    return byId(users.data?.users.filter((user) => user.active && user.role !== 'customer'))
  }

  const setCondition = (key: string, changes: Partial<ConditionDraft>) =>
    setDraft((current) => ({
      ...current,
      conditions: current.conditions.map((each) =>
        each.key === key ? { ...each, ...changes } : each,
      ),
    }))
  const setAction = (key: string, changes: Partial<ActionDraft>) =>
    setDraft((current) => ({
      ...current,
      actions: current.actions.map((each) => (each.key === key ? { ...each, ...changes } : each)),
    }))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const found = problemWith(draft) ?? ''
    setProblem(found)
    save.reset()
    if (found) return

    save.mutate(
      {
        method: rule ? 'PATCH' : 'POST',
        path: rule ? `/automation_rules/${rule.id}` : '/automation_rules',
        json: serializeRule(draft),
      },
      {
        onSuccess: () => {
          toast.success('Rule saved')
          onClose()
        },
      },
    )
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-5 rounded-lg border p-4">
      <h2 className="font-medium">{readOnly ? 'View rule' : rule ? 'Edit rule' : 'New rule'}</h2>
      <PickerStatus
        lists={[
          ['Categories', categories],
          ['Teams', teams],
          ['People', users],
          ['Tags', tags],
        ]}
      />
      <Editable when={!readOnly} className="space-y-5">
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Rule name" className="min-w-56 flex-1">
          {(props) => (
            <Input
              {...props}
              autoFocus
              maxLength={100}
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          )}
        </Field>
        <Field label="When" className="flex flex-col">
          {(props) => (
            <NativeSelect
              {...props}
              value={draft.trigger}
              onChange={(e) => setDraft({ ...draft, trigger: e.target.value as Trigger })}
            >
              {Object.entries(TRIGGER_LABELS).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Check
          checked={draft.active}
          onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
        >
          Active
        </Check>
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">If all of these are true</legend>
        {draft.conditions.length === 0 && (
          <p className="text-sm text-muted-foreground">No conditions: every ticket matches.</p>
        )}
        {draft.conditions.map((condition, index) => {
          const name = `Condition ${index + 1}`
          const { key, field, operator } = condition
          return (
            <div key={key} className="flex flex-wrap items-center gap-2">
              <NativeSelect
                aria-label={`${name} field`}
                value={field}
                onChange={(e) =>
                  setCondition(key, {
                    ...newCondition(e.target.value as ConditionField),
                    key,
                  })
                }
              >
                {Object.entries(FIELD_LABELS).map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                aria-label={`${name} operator`}
                value={operator}
                onChange={(e) =>
                  setCondition(key, withOperator(condition, e.target.value as Operator))
                }
              >
                {FIELD_OPERATORS[field].map((value) => (
                  <option key={value} value={value}>
                    {OPERATOR_LABELS[value]}
                  </option>
                ))}
              </NativeSelect>
              {isText(field) && operator === 'in' ? (
                <ChipInput
                  name={`${name} value`}
                  values={condition.values}
                  text={condition.value}
                  onChange={(changes) => setCondition(key, changes)}
                />
              ) : isText(field) ? (
                <Input
                  aria-label={`${name} value`}
                  className="w-56"
                  value={condition.value}
                  onChange={(e) => setCondition(key, { value: e.target.value })}
                />
              ) : operator === 'in' ? (
                <div role="group" aria-label={`${name} values`} className="flex flex-wrap gap-3">
                  {conditionChoices(field).map((choice) => (
                    <Check
                      key={choice.value}
                      checked={condition.values.includes(choice.value)}
                      onChange={(e) =>
                        setCondition(key, {
                          values: e.target.checked
                            ? [...condition.values, choice.value]
                            : condition.values.filter((each) => each !== choice.value),
                        })
                      }
                    >
                      {choice.label}
                    </Check>
                  ))}
                </div>
              ) : (
                <Picker
                  name={`${name} value`}
                  value={condition.value}
                  choices={conditionChoices(field)}
                  onChange={(value) => setCondition(key, { value })}
                />
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove condition ${index + 1}`}
                onClick={() =>
                  setDraft({ ...draft, conditions: draft.conditions.filter((c) => c.key !== key) })
                }
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          )
        })}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={draft.conditions.length >= MAX_ITEMS}
          onClick={() => setDraft({ ...draft, conditions: [...draft.conditions, newCondition()] })}
        >
          <Plus aria-hidden /> Add condition
        </Button>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Then do this</legend>
        {draft.actions.map((action, index) => {
          const name = `Action ${index + 1}`
          const { key, type, value } = action
          return (
            <div key={key} className="flex flex-wrap items-center gap-2">
              <NativeSelect
                aria-label={`${name} type`}
                value={type}
                onChange={(e) =>
                  setAction(key, { type: e.target.value as ActionType, value: '' })
                }
              >
                {Object.entries(ACTION_LABELS).map(([each, text]) => (
                  <option key={each} value={each}>
                    {text}
                  </option>
                ))}
              </NativeSelect>
              {type === 'add_tag' ? (
                <Input
                  aria-label={`${name} value`}
                  list={tagList}
                  maxLength={40}
                  className="w-56"
                  value={value}
                  onChange={(e) => setAction(key, { value: e.target.value })}
                />
              ) : (
                <Picker
                  name={`${name} value`}
                  value={value}
                  choices={actionChoices(type)}
                  onChange={(next) => setAction(key, { value: next })}
                />
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove action ${index + 1}`}
                onClick={() =>
                  setDraft({ ...draft, actions: draft.actions.filter((a) => a.key !== key) })
                }
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          )
        })}
        <datalist id={tagList}>
          {tags.data?.tags.map((tag) => (
            <option key={tag.id} value={tag.name} />
          ))}
        </datalist>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={draft.actions.length >= MAX_ITEMS}
          onClick={() => setDraft({ ...draft, actions: [...draft.actions, newAction()] })}
        >
          <Plus aria-hidden /> Add action
        </Button>
      </fieldset>

      </Editable>

      <ErrorMessage error={problem || save.error} />
      <div className="flex gap-2">
        {!readOnly && (
          <Button type="submit" disabled={save.isPending}>
            Save rule
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onClose}>
          {readOnly ? 'Close' : 'Cancel'}
        </Button>
      </div>
    </form>
  )
}
