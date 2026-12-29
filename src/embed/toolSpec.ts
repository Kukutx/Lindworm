/**
 * Tools as a language model (or anything else that speaks in named calls with JSON arguments) sees them: how one is
 * described, how its input is checked and what running it answers. A domain describes its own operations in these
 * terms (`Domain.tools`), and so does a deployment's extension. Nothing here touches a browser or a network.
 */
export type JsonSchema = {
  type: 'object'
  properties: Record<string, { type: string; description?: string; enum?: readonly string[]; minimum?: number; maximum?: number }>
  required?: string[]
  additionalProperties: false
}

export interface ToolSpec {
  name: string
  description: string
  input_schema: JsonSchema
  /**
   * What calling it does, so a host can decide what needs a person's say-so:
   *   read       looks, changes nothing
   *   view       changes what is on screen, nothing in the business
   *   operation  changes what happens in the business
   */
  effect: 'read' | 'view' | 'operation'
}

/** What running a tool answers: something to hand straight back to the model. */
export type ToolResult = { ok: true; result: unknown } | { ok: false; error: string }

export class ToolInputError extends Error {}

/** Checks tool input against its schema: required fields, types, enumerations, no extras. */
export function checkInput(spec: ToolSpec, input: unknown): Record<string, unknown> {
  if (input === undefined || input === null) input = {}
  if (typeof input !== 'object' || Array.isArray(input)) throw new ToolInputError(`${spec.name}: input must be an object`)
  const given = input as Record<string, unknown>
  const { properties, required = [] } = spec.input_schema
  for (const key of required) if (given[key] === undefined) throw new ToolInputError(`${spec.name}: "${key}" is required`)
  for (const [key, value] of Object.entries(given)) {
    const rule = properties[key]
    if (!rule) throw new ToolInputError(`${spec.name}: unknown field "${key}"`)
    const type = rule.type === 'integer' ? 'number' : rule.type
    if (typeof value !== type || (rule.type === 'integer' && !Number.isInteger(value))) throw new ToolInputError(`${spec.name}: "${key}" must be ${rule.type === 'integer' ? 'an integer' : `${rule.type === 'object' ? 'an' : 'a'} ${rule.type}`}`)
    if (rule.enum && !rule.enum.includes(value as string)) throw new ToolInputError(`${spec.name}: "${key}" must be one of ${rule.enum.join(', ')}`)
    if (typeof value === 'number' && ((rule.minimum !== undefined && value < rule.minimum) || (rule.maximum !== undefined && value > rule.maximum))) throw new ToolInputError(`${spec.name}: "${key}" is out of range`)
  }
  return given
}

/** Tool definitions in the shape the Anthropic Messages API takes. */
export const toAnthropicTools = (tools: readonly ToolSpec[]) => tools.map(({ name, description, input_schema }) => ({ name, description, input_schema }))

/** Tool definitions in the shape OpenAI-style function calling takes. */
export const toOpenAITools = (tools: readonly ToolSpec[]) => tools.map(({ name, description, input_schema }) => ({ type: 'function' as const, function: { name, description, parameters: input_schema } }))
