import { useEffect, useId, useRef, useState } from 'react'
import { sendCommand, useCanAct } from '../../../app/command'
import { Action, Actions } from '../../../components/ui/card'
import { actionClass } from '../../../components/ui/cardHead'
import { cx } from '../../../components/ui/cx'
import { t } from '../../../i18n'
import type { Value } from '../../../twin/expression'
import { inputProblem, type CommandModel, type InputModel } from '../../../twin/model'
import type { Entity } from '../../../twin/state'
import type { Twin } from '../twin'
import { figure, say } from '../words'

/** What may be done to a thing now: a button for each command, and for one that has to be told something, its form. */
export function Commands({ twin, entity }: { twin: Twin; entity: Entity }) {
  const [open, setOpen] = useState<string | null>(null)
  /** The command whose form was last closed: the keyboard goes back to its button. */
  const [back, setBack] = useState<string | null>(null)
  const commands = Object.entries(twin.model.types[entity.type].commands ?? {}).filter(([key]) => twin.state.allows(entity, key))
  const canAct = useCanAct()
  if (!commands.length || !canAct) return null
  // One that is no longer allowed takes its form with it.
  const asked = commands.find(([key]) => key === open)
  if (asked) return <Form key={asked[0]} twin={twin} entity={entity} name={asked[0]} command={asked[1]} onClose={() => (setOpen(null), setBack(open))} />
  return (
    <Actions>
      {commands.map(([key, command], i) =>
        command.inputs && Object.keys(command.inputs).length ? (
          <button key={key} autoFocus={back === key} className={actionClass(i === 0 && commands.length === 1)} onClick={() => setOpen(key)}>
            {say(twin, command.label)}…
          </button>
        ) : (
          <Action key={key} primary={i === 0 && commands.length === 1} onClick={() => sendCommand({ type: 'command', entity: entity.id, command: key })}>
            {say(twin, command.label)}
          </Action>
        ),
      )}
    </Actions>
  )
}

/** What a field starts with: what the model says, else the least there is to choose. */
function first(twin: Twin, entity: Entity, input: InputModel): Value {
  const given = input.initial === undefined ? null : twin.state.value(input.initial, entity)
  switch (input.kind) {
    case 'flag':
      return given === true
    case 'text':
      return given === null ? '' : String(given)
    case 'choice': {
      const options = Object.keys(input.options ?? {})
      return options.includes(String(given)) ? String(given) : options[0]
    }
    default: {
      const n = typeof given === 'number' ? given : (input.min ?? 0)
      const step = input.step ?? 0
      const rounded = step > 0 ? Number((Math.round(n / step) * step).toFixed(6)) : n
      return Math.min(input.max ?? Infinity, Math.max(input.min ?? -Infinity, rounded))
    }
  }
}

function Form({ twin, entity, name, command, onClose }: { twin: Twin; entity: Entity; name: string; command: CommandModel; onClose: () => void }) {
  const inputs = Object.entries(command.inputs ?? {})
  const [values, setValues] = useState<Record<string, Value>>(() => Object.fromEntries(inputs.map(([key, input]) => [key, first(twin, entity, input)])))
  const id = useId()
  const wrong = inputProblem(command, values) !== null
  const form = useRef<HTMLFormElement>(null)
  // The button that opened it is gone: the keyboard goes on from here, and no field makes a phone's keyboard cover it.
  useEffect(() => form.current?.focus({ preventScroll: true }), [])
  return (
    <form ref={form} tabIndex={-1} aria-labelledby={id} noValidate onSubmit={(e) => e.preventDefault()} className="outline-none mt-[9px] border-t border-line pt-[8px]">
      <div id={id} className="text-[11.5px] font-bold text-ink phone:text-[12.5px]">{say(twin, command.label)}</div>
      {inputs.map(([key, input]) => (
        <Field key={key} twin={twin} input={input} value={values[key]} onChange={(value) => setValues((v) => ({ ...v, [key]: value }))} />
      ))}
      <Actions>
        <Action
          primary
          disabled={wrong}
          onClick={async () => {
            const answer = await sendCommand({ type: 'command', entity: entity.id, command: name, inputs: values })
            if (answer.ok) onClose()
            return answer
          }}
        >
          {t('Send')}
        </Action>
        <button type="button" className={actionClass()} onClick={onClose}>
          {t('Cancel')}
        </button>
      </Actions>
    </form>
  )
}

const FIELD = 'tnum h-[28px] min-w-0 rounded-[8px] border border-line-2 bg-card px-[8px] text-[11.5px] font-semibold text-ink phone:h-[44px] phone:rounded-[11px] phone:text-[16px] touch:h-[44px]'

function Field({ twin, input, value, onChange }: { twin: Twin; input: InputModel; value: Value; onChange: (value: Value) => void }) {
  const id = useId()
  const { kind = 'number', min, max, step } = input
  // What is typed is kept as typed: "1." is on its way to being a number.
  const [text, setText] = useState(String(value ?? ''))
  const typed = kind === 'number' && !(typeof value === 'number' && value >= (min ?? -Infinity) && value <= (max ?? Infinity))
  const range = min !== undefined && max !== undefined ? `${figure(min, 1).replace(/[.,]0$/, '')} – ${figure(max, 1).replace(/[.,]0$/, '')}` : ''
  return (
    <div className="flex min-h-[36px] items-center gap-[8px] py-[4px]">
      <label htmlFor={id} className="min-w-0 flex-1 text-[11.5px] leading-[1.3] text-ink-2 phone:text-[12.5px]">
        {say(twin, input.label)}
        {range && <span className="tnum block text-[10.5px] text-mute phone:text-[11.5px]">{range}</span>}
      </label>
      {kind === 'choice' ? (
        <select id={id} value={String(value)} onChange={(e) => onChange(e.target.value)} className={cx(FIELD, 'max-w-[60%]')}>
          {Object.entries(input.options ?? {}).map(([key, label]) => (
            <option key={key} value={key}>
              {say(twin, label)}
            </option>
          ))}
        </select>
      ) : kind === 'flag' ? (
        <input id={id} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} className="h-[18px] w-[18px] accent-brand phone:h-[24px] phone:w-[24px]" />
      ) : kind === 'text' ? (
        <input id={id} type="text" maxLength={300} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} className={cx(FIELD, 'w-[55%]')} />
      ) : (
        <>
          <input
            id={id}
            type="number"
            inputMode="decimal"
            min={min}
            max={max}
            step={step ?? 'any'}
            aria-invalid={typed}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              onChange(e.target.value.trim() === '' ? null : Number(e.target.value))
            }}
            className={cx(FIELD, 'w-[86px] text-right', typed && 'border-bad-ink')}
          />
          {input.unit && <span className="shrink-0 text-[11.5px] text-mute phone:text-[12.5px]">{say(twin, input.unit)}</span>}
        </>
      )}
    </div>
  )
}
