/** The rule builder's draft rows, and how they become the API's JSON. */
import type { Action, ActionType, AutomationRule, ConditionField, Operator, Trigger } from './api'

export const FIELD_OPERATORS: Record<ConditionField, Operator[]> = {
  category_id: ['eq', 'neq', 'in'],
  priority: ['eq', 'neq', 'in'],
  channel: ['eq', 'neq', 'in'],
  subject: ['eq', 'neq', 'contains', 'in'],
  description: ['eq', 'neq', 'contains', 'in'],
  requester_email: ['eq', 'neq', 'contains', 'in'],
}

export const FIELD_LABELS: Record<ConditionField, string> = {
  category_id: 'Category',
  priority: 'Priority',
  channel: 'Channel',
  subject: 'Subject',
  description: 'Description',
  requester_email: 'Requester email',
}

export const OPERATOR_LABELS: Record<Operator, string> = {
  eq: 'is',
  neq: 'is not',
  contains: 'contains',
  in: 'is any of',
}

export const ACTION_LABELS: Record<ActionType, string> = {
  set_priority: 'Set priority',
  set_status: 'Set status',
  set_team: 'Set team',
  set_assignee: 'Assign to',
  add_tag: 'Add tag',
}

export const TRIGGER_LABELS: Record<Trigger, string> = {
  ticket_created: 'A ticket is created',
  ticket_updated: 'A ticket is updated',
}

export const MAX_ITEMS = 20

export interface ConditionDraft {
  key: string
  field: ConditionField
  operator: Operator
  /** The chosen or typed value; comma separated for "is any of" on text. */
  value: string
  /** The ticks for "is any of" on a fixed set of choices. */
  values: string[]
}

export interface ActionDraft {
  key: string
  type: ActionType
  value: string
}

export interface RuleDraft {
  name: string
  active: boolean
  trigger: Trigger
  conditions: ConditionDraft[]
  actions: ActionDraft[]
}

/** Text is typed; everything else is picked from a list. */
export const isText = (field: ConditionField) =>
  field === 'subject' || field === 'description' || field === 'requester_email'

export const newCondition = (field: ConditionField = 'subject'): ConditionDraft => ({
  key: crypto.randomUUID(),
  field,
  operator: 'eq',
  value: '',
  values: [],
})

export const newAction = (type: ActionType = 'set_priority'): ActionDraft => ({
  key: crypto.randomUUID(),
  type,
  value: '',
})

export function toDraft(rule?: AutomationRule): RuleDraft {
  if (!rule) {
    return {
      name: '',
      active: true,
      trigger: 'ticket_created',
      conditions: [],
      actions: [newAction()],
    }
  }
  return {
    name: rule.name,
    active: rule.active,
    trigger: rule.trigger,
    conditions: rule.conditions.map(({ field, operator, value }) => {
      const list = (Array.isArray(value) ? value : [value]).map(String)
      return { ...newCondition(field), operator, value: list.join(', '), values: list }
    }),
    actions: rule.actions.map(({ type, value }: Action) => ({
      ...newAction(type),
      value: String(value),
    })),
  }
}

function operands({ field, operator, value, values }: ConditionDraft) {
  if (operator !== 'in') return [value.trim()].filter(Boolean)
  const list = isText(field) ? value.split(',').map((each) => each.trim()) : values
  return list.filter(Boolean)
}

/** The first thing wrong with a draft, or nothing. */
export function problemWith({ name, conditions, actions }: RuleDraft) {
  if (!name.trim()) return 'Give the rule a name.'
  const empty = conditions.findIndex((condition) => operands(condition).length === 0)
  if (empty >= 0) return `Condition ${empty + 1} needs a value.`
  if (actions.length === 0) return 'Add at least one action.'
  const unset = actions.findIndex((action) => !action.value.trim())
  if (unset >= 0) return `Action ${unset + 1} needs a value.`
}

/** Ids travel as numbers. */
export function serializeRule({ name, active, trigger, conditions, actions }: RuleDraft) {
  return {
    name: name.trim(),
    active,
    trigger,
    conditions: conditions.map((condition) => {
      const { field, operator } = condition
      const list = operands(condition).map((each) =>
        field === 'category_id' ? Number(each) : each,
      )
      return { field, operator, value: operator === 'in' ? list : list[0] }
    }),
    actions: actions.map(({ type, value }) => ({
      type,
      value: type === 'set_team' || type === 'set_assignee' ? Number(value) : value.trim(),
    })),
  }
}
