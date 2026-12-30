import { describe, expect, it } from 'vitest'
import { compile } from './expression'
import { minutesUntil, trendOf } from './forecast'
import { mapMessage } from './mapping'
import { readingsOf, readModel, type TwinModel } from './model'
import { patchProblem } from './protocol'
import { Watch } from './rules'
import { compare } from './scenario'
import { advance, canRun, carryOut, pathOf, prime } from './simulate'
import { TwinState, turnTo } from './state'

const file = (): TwinModel => ({
  id: 'water',
  title: 'Water works',
  clock: { start: 600, rate: 1 },
  places: [
    { id: 'North', name: 'North', origin: [0, 0], size: [40, 30], measure: { value: "avg('tank.level')", label: 'full' } },
    { id: 'South', name: 'South', origin: [100, 0], size: [40, 30] },
  ],
  types: {
    tank: {
      label: 'Tank',
      size: [4, 5, 4],
      parts: [{ shape: 'cylinder', size: [4, 5], level: 'level / 100' }],
      properties: { level: { label: 'Level', min: 0, max: 100, initial: 50, unit: '%', chart: true }, feed: { label: 'Fed by', kind: 'ref' } },
      status: { value: "level < 20 ? 'low' : 'ok'", states: { low: { label: 'Low', tone: 'amber', say: '{id} is down to {level | 0} %' }, ok: { label: 'Fine', tone: 'green' } } },
      simulate: { level: "clamp(level + (feed.flow - lever('demand')) * dt, 0, 100)" },
    },
    pump: {
      label: 'Pump',
      size: [1, 1, 1],
      parts: [{ size: [1, 1, 1], status: true }],
      properties: { on: { label: 'On', kind: 'flag', initial: true }, flow: { label: 'Flow', initial: 0 } },
      simulate: { flow: 'on ? 2 : 0' },
      commands: { stop: { label: 'Stop', when: 'on', set: { on: 'false' }, say: '{id} stopped' }, start: { label: 'Start', when: '!on', set: { on: 'true' } } },
    },
    cart: { label: 'Cart', size: [1, 1, 2], parts: [{ size: [1, 1, 2] }], properties: { load: { label: 'Load', initial: 0 } }, speed: '10' },
  },
  routes: { round: { points: [[0, 0], [10, 0], [10, 10], [0, 10]], loop: true, stops: [{ at: 1, minutes: '0.5', set: { load: 'load + 1' } }] } },
  entities: [
    { id: 'T-1', type: 'tank', place: 'North', at: [0, 0], properties: { feed: 'P-1' } },
    { id: 'T-2', type: 'tank', place: 'South', at: [0, 0], properties: { feed: 'P-2', level: 90 } },
    { id: 'P-{n}', type: 'pump', place: 'North', at: [5, 5, 90], repeat: { count: 2, step: [2, 0], pad: 1 } },
    { id: 'C-1', type: 'cart', place: 'North', route: 'round' },
  ],
  rules: [{ id: 'low', type: 'tank', when: 'level < 20', until: 'level > 30', for: 2, severity: 'warning', text: '{id} is low' }],
  levers: [{ key: 'demand', label: 'Demand', min: 0, max: 10, step: 0.5, now: 1 }],
})
const made = (change?: (m: TwinModel) => void) => {
  const source = file()
  change?.(source)
  const { model, problems } = readModel(source)
  expect(problems).toEqual([])
  const state = new TwinState(model!)
  prime(state)
  return state
}

describe('a model file', () => {
  it('is read, its repeated things written out', () => {
    const state = made()
    expect([...state.entities.keys()]).toEqual(['T-1', 'T-2', 'P-1', 'P-2', 'C-1'])
    expect(state.entities.get('P-2')).toMatchObject({ x: 7, z: 5, heading: 90, place: 'North', properties: { on: true, flow: 0 } })
    expect(canRun(state.model)).toBe(true)
  })

  it('with anything wrong in it is not used, and all that is wrong is said, with where', () => {
    const bad = file()
    bad.types.tank.status!.value = 'level <'
    bad.types.pump.commands!.stop.set = { missing: '1' }
    bad.types.cart.parts = [{ size: [1, 2] }]
    bad.entities.push({ id: 'T-1', type: 'tank', at: [0, 0] }, { id: 'X', type: 'nothing', at: [0, 0] }, { id: 'Y', type: 'cart' }, { id: 'Z', type: 'cart', at: [0, 0], place: 'West' })
    bad.rules![0].text = '{id'
    bad.rules!.push({ ...bad.rules![0], id: 'x', text: '{1 +}' })
    const { model, problems } = readModel(bad)
    expect(model).toBeNull()
    for (const part of ['types.tank.status.value: expected a value', 'types.pump.commands.stop.set.missing: no such property', 'types.cart.parts[0].size: expected 3 numbers', '"T-1" is there twice', 'no type "nothing"', 'needs a position or a route', 'no place "West"', 'rules[1].text: expected a value'])
      expect(problems.some((p) => p.includes(part)), `${part} in ${problems.join(' | ')}`).toBe(true)
    for (const nothing of [null, 3, [], 'x', {}]) expect(readModel(nothing).model).toBeNull()
    expect(readModel({ ...file(), entities: [{ id: 'T{n}', type: 'tank', at: [0, 0], repeat: { count: 1e9, step: [1, 1] } }] }).problems[0]).toContain('more than')
  })

  it('says of every formula what it speaks of that is not there, and of every setting nobody reads', () => {
    const bad = file()
    Object.assign(bad.types.tank, { simualte: {} })
    bad.types.tank.line = '{levl | 0} of {pump.flow}'
    bad.types.pump.line = "{count('pump', 'nowhere')}"
    bad.kpis = [
      { key: 'a', label: 'A', value: 'level' },
      { key: 'b', label: 'B', value: "sum('tank') + sum('tank.lvl') + sum('tnk.level') + lever('nothing')" },
    ]
    const { problems } = readModel(bad)
    expect(problems).toEqual(
      expect.arrayContaining([
        'types.tank.simualte: there is no such setting',
        'types.tank.line: tank has no property "levl"',
        'types.tank.line: tank has no property "pump"',
        'types.pump.line: pump has no state "nowhere"',
        expect.stringContaining('kpis[0].value: "level" means nothing here'),
        "kpis[1].value: sum('tank') needs a property: sum('tank.…')",
        'kpis[1].value: tank has no property "lvl"',
        'kpis[1].value: no type "tnk"',
        'kpis[1].value: no lever "nothing"',
      ]),
    )
    expect(problems).toHaveLength(9)
    // What any formula may say, and what a thing always has, needs no property of that name.
    const fine = file()
    fine.types.tank.line = "{id} {place} {moving ? clock : dt + seconds} {count('pump')}"
    expect(readModel(fine).problems).toEqual([])
  })
})

describe('the state of a twin', () => {
  it('answers formulas about one thing, its own place, or some places', () => {
    const state = made()
    const tank = state.entities.get('T-1')!
    advance(state, 0.5)
    expect(state.value('feed.flow', tank)).toBe(2)
    expect(state.value("avg('tank.level')", null, ['South'])).toBeGreaterThan(80)
    expect(state.value("count('pump')", tank)).toBe(2)
    expect(state.value("count('pump')", state.entities.get('T-2')!)).toBe(0)
    expect(state.value("total('pump.flow')", state.entities.get('T-2')!)).toBe(4)
    expect(state.value("count('tank', 'ok')", null, null)).toBe(2)
  })

  it('takes what is reported and leaves the rest; a thing of an unknown type is refused, one of a known type joins', () => {
    const state = made()
    expect(state.report({ id: 'T-1', properties: { level: 12, colour: 'red' } }, 5)).toBe(true)
    expect(state.entities.get('T-1')).toMatchObject({ properties: { level: 12, feed: 'P-1' }, at: 5 })
    expect(state.entities.get('T-1')!.properties).not.toHaveProperty('colour')
    expect(state.statusOf(state.entities.get('T-1')!)).toBe('low')
    expect(state.report({ id: 'C-1', pose: { x: 3, z: 4, heading: 45 } })).toBe(true)
    expect(state.entities.get('C-1')).toMatchObject({ x: 3, z: 4, heading: 45 })
    expect(state.report({ id: 'new', type: 'boat' })).toBe(false)
    expect(state.report({ id: 'new' })).toBe(false)
    const before = state.roster
    expect(state.report({ id: 'C-9', type: 'cart', place: 'South', pose: { x: 1, z: 1 } })).toBe(true)
    expect(state.roster).toBeGreaterThan(before)
    const gone: string[] = []
    state.onGone = (e) => gone.push(e.id)
    state.remove('C-9')
    state.remove('C-9')
    expect(gone).toEqual(['C-9'])
  })

  it('leaves what nobody has reported out of an average, a highest and a lowest', () => {
    const state = made()
    state.report({ id: 'T-1', properties: { level: 40 } })
    state.report({ id: 'T-2', properties: { level: null } })
    expect(['avg', 'highest', 'lowest', 'sum'].map((f) => state.value(`${f}('tank.level')`, null, null))).toEqual([40, 40, 40, 40])
  })

  it('put back is as it was, and goes on exactly as it did', () => {
    const state = made((m) => (m.types.pump.simulate = { flow: 'on ? 1.5 + rand() : 0' }))
    advance(state, 7)
    const kept = state.capture()
    advance(state, 9)
    const after = state.capture()
    state.restore(kept)
    expect(state.capture()).toEqual(kept)
    advance(state, 9)
    expect(state.capture()).toEqual(after)
    // Things that came since are gone again.
    state.report({ id: 'C-9', type: 'cart' })
    state.restore(kept)
    expect(state.entities.has('C-9')).toBe(false)
  })

  it('between two states, what moves stands between, the short way round', () => {
    const state = made()
    const cart = () => state.entities.get('C-1')!
    Object.assign(cart(), { x: 0, z: 0, heading: 350 })
    const a = state.capture()
    Object.assign(cart(), { x: 10, z: 4, heading: 10 })
    const b = state.capture()
    state.restore(a, b, 0.5)
    expect(cart()).toMatchObject({ x: 5, z: 2, heading: 360 })
    expect(turnTo(350, 10)).toBe(20)
    expect(turnTo(10, 350)).toBe(-20)
  })
})

describe('what a model says would happen', () => {
  it('runs by its formulas, says so in the feed when a state is reached, and obeys commands', () => {
    const state = made()
    const tank = state.entities.get('T-1')!
    advance(state, 10)
    expect(tank.properties.level).toBeCloseTo(59, 5)
    expect(carryOut(state, { type: 'command', entity: 'P-1', command: 'stop' })).toEqual({ ok: true })
    expect(carryOut(state, { type: 'command', entity: 'P-1', command: 'stop' })).toEqual({ ok: false, reason: 'invalid_state' })
    expect(carryOut(state, { type: 'command', entity: 'P-9', command: 'stop' })).toEqual({ ok: false, reason: 'not_found' })
    for (const bad of [null, {}, { type: 'command', entity: 'P-1', command: 'constructor' }]) expect(carryOut(state, bad)).toEqual({ ok: false, reason: 'invalid' })
    expect(state.events[0]).toMatchObject({ text: '{id} stopped', params: { id: 'P-1' }, entity: 'P-1' })
    advance(state, 45)
    expect(tank.properties.level).toBeLessThan(20)
    expect(state.events[0]).toMatchObject({ text: '{id} is down to {level | 0} %', tone: 'amber', params: { id: 'T-1' } })
  })

  it('obeys one command with many things at once: those of a place, or those that name the one it is given to', () => {
    const house = {
      id: 'h',
      title: 'H',
      places: ['A', 'B'].map((id, i) => ({ id, name: id, origin: [i * 50, 0], size: [20, 20], ...(id === 'A' ? { desk: 'HUB' } : {}) })),
      types: {
        hub: { label: 'Hub', size: [1, 1, 1], properties: { mode: { label: 'Mode', kind: 'text', initial: 'home' } }, commands: { leave: { label: 'Leave', inputs: { to: { label: 'To', min: 5, max: 25 } }, set: { mode: "'away'", 'lamp.on': 'false', 'room.target': 'min(target, input.to)' } } } },
        room: { label: 'Room', size: [4, 0.1, 4], properties: { target: { label: 'Target', initial: 20 }, lit: { label: 'Lit', initial: 0 } }, commands: { dark: { label: 'Dark', set: { 'lamp[room].on': 'false', lit: "count('lamp', 'on')" } } } },
        lamp: { label: 'Lamp', size: [1, 1, 1], status: { value: "on ? 'on' : 'off'", states: { on: { label: 'On', tone: 'amber' }, off: { label: 'Off', tone: 'grey' } } }, properties: { room: { label: 'Room', kind: 'ref' }, on: { label: 'On', kind: 'flag', initial: true } } },
      },
      entities: [
        { id: 'HUB', type: 'hub', place: 'A', at: [0, 0] },
        { id: 'R1', type: 'room', place: 'A', at: [0, 0] },
        { id: 'R2', type: 'room', place: 'A', at: [5, 0], properties: { target: 12 } },
        { id: 'L1', type: 'lamp', place: 'A', at: [0, 0], properties: { room: 'R1' } },
        { id: 'L2', type: 'lamp', place: 'A', at: [5, 0], properties: { room: 'R2' } },
        { id: 'L3', type: 'lamp', place: 'B', at: [0, 0], properties: { room: 'R1' } },
        { id: 'L4', type: 'lamp', place: 'B', at: [0, 0] },
      ],
    }
    const { model, problems } = readModel(house)
    expect(problems).toEqual([])
    const lamps = (s: TwinState) => ['L1', 'L2', 'L3', 'L4'].map((id) => s.entities.get(id)!.properties.on)
    const one = new TwinState(model!)
    expect(carryOut(one, { type: 'command', entity: 'R1', command: 'dark' })).toEqual({ ok: true })
    expect(lamps(one)).toEqual([false, true, false, true])
    expect(one.entities.get('R1')!.properties.lit).toBe(1)
    const all = new TwinState(model!)
    expect(carryOut(all, { type: 'command', entity: 'HUB', command: 'leave', inputs: { to: 16 } })).toEqual({ ok: true })
    expect(lamps(all)).toEqual([false, false, true, true])
    // Worked out for each of them, from what is its own.
    expect(['R1', 'R2'].map((id) => all.entities.get(id)!.properties.target)).toEqual([16, 12])
    // Behind a gateway a lamp's switch is a reading, though only the hub's command is said to change it.
    expect([...readingsOf(model!, 'lamp')]).toEqual(['on'])

    const wrong = structuredClone(house) as typeof house & { types: { hub: { commands: { leave: { set: Record<string, string> } } } } }
    wrong.types.hub.commands.leave.set = { 'dragon.on': 'false', 'lamp.off': 'false', 'lamp[on].on': 'false', 'lamp.on': 'mode', 'lamp.': '1' } as never
    wrong.places[1].desk = 'HUB'
    expect(readModel(wrong).problems.join('\n')).toMatch(/dragon.on: no type "dragon"[\s\S]*/)
    expect(readModel(wrong).problems).toHaveLength(6)
  })

  it('adds up the things that refer to one, wherever they stand', () => {
    const state = made((m) => {
      m.types.pump.properties!.drain = { label: 'Drains', initial: "sum('tank[feed].level')" }
      m.types.pump.simulate!.drain = "sum('tank[feed].level') + 1000 * count('tank[feed]')"
    })
    // T-2 stands in the south, and is fed from the north.
    expect(state.value("sum('tank[feed].level')", state.entities.get('P-2')!)).toBe(90)
    expect(state.value("count('tank[feed]', 'ok')", state.entities.get('P-1')!)).toBe(1)
    advance(state, 0.5)
    expect(state.entities.get('P-2')!.properties.drain).toBeCloseTo(1089.5, 5)
    expect(['avg', 'highest', 'lowest', 'total'].map((f) => state.value(`${f}('tank[feed].level')`, state.entities.get('P-2')!))).toEqual(Array(4).fill(state.entities.get('T-2')!.properties.level))
    // One that is fed from elsewhere is counted there.
    state.report({ id: 'T-2', properties: { feed: 'P-1' } })
    expect(['P-1', 'P-2'].map((id) => state.value("count('tank[feed]')", state.entities.get(id)!))).toEqual([2, 0])
    // Only from a property that refers to a thing, and only where there is a thing it could refer to.
    const wrong = readModel({ ...file(), kpis: [{ key: 'a', label: 'A', value: "sum('tank[feed].level')" }, { key: 'b', label: 'B', value: "sum('tank[level].level')" }] })
    expect(wrong.problems.length).toBeGreaterThanOrEqual(2)
  })

  it('does not depend on the order its things are listed in', () => {
    const at = (turned: boolean) => {
      const state = made((m) => {
        for (const type of [m.types.tank, m.types.pump]) type.properties!.near = { label: 'Near', initial: 0 }
        m.types.tank.simulate!.near = "avg('tank.level') + sum('pump.flow')"
        m.entities.splice(1, 0, { id: 'T-3', type: 'tank', place: 'North', at: [9, 0], properties: { feed: 'P-1', level: 10 } })
        if (turned) m.entities.reverse()
      })
      advance(state, 7)
      return Object.fromEntries([...state.entities].filter(([, e]) => e.type === 'tank').map(([id, e]) => [id, e.properties]).sort())
    }
    expect(at(true)).toEqual(at(false))
  })

  it('runs in steps as long as its clock says', () => {
    const steps = (step?: number) => {
      const state = made((m) => {
        if (step) m.clock!.step = step
        m.types.pump.properties!.steps = { label: 'Steps', initial: 0 }
        m.types.pump.simulate!.steps = 'steps + 1'
      })
      advance(state, 6)
      return state.entities.get('P-1')!.properties.steps
    }
    expect([steps(), steps(0.1), steps(2)]).toEqual([12, 60, 3])
    expect(readModel({ ...file(), clock: { step: 0 } }).problems).toEqual([expect.stringContaining('clock.step')])
  })

  it('says what else a finding has a hold on, by the ties its rule names', () => {
    const state = made((m) => {
      m.rules = [{ id: 'off', type: 'pump', when: 'on == false', severity: 'critical', text: '{id} is off', affects: ['tank[feed]'] }, { id: 'low', type: 'tank', when: 'level < 60', severity: 'info', text: '{id}', affects: ['feed'] }]
    })
    state.report({ id: 'P-1', properties: { on: false } })
    const found = () => Object.fromEntries(new Watch(state.model).look(state).map((f) => [f.id, f.affects.map((e) => e.id)]))
    expect(found()).toEqual({ 'off:P-1': ['T-1'], 'low:T-1': ['P-1'] })
    state.report({ id: 'T-2', properties: { feed: 'P-1' } })
    state.report({ id: 'T-1', properties: { feed: null } })
    expect(found()).toEqual({ 'off:P-1': ['T-2'], 'low:T-1': [] })
    const wrong = (affects: unknown) => readModel({ ...file(), rules: [{ id: 'low', type: 'tank', when: 'true', severity: 'info', text: 'x', affects }] }).problems
    for (const bad of ['feed', ['level'], ['tank[level]'], ['tnk[feed]'], ['tank.level'], ['a b']]) expect(wrong(bad), String(bad)).toHaveLength(1)
    expect(wrong(['feed', 'tank[feed]'])).toEqual([])
  })

  it('is told what a command needs, and takes no other', () => {
    const state = made((m) => {
      m.types.tank.commands = {
        set: { label: 'Fill to', inputs: { to: { label: 'Level', min: 0, max: 80 }, how: { label: 'How', kind: 'choice', options: { slow: 'Slowly', fast: 'Fast' } } }, set: { level: "input.how == 'fast' ? input.to : input.to / 2" }, say: '{id} to {input.to | 0} %' },
      }
    })
    const set = (inputs?: unknown) => carryOut(state, { type: 'command', entity: 'T-1', command: 'set', ...(inputs === undefined ? {} : { inputs }) })
    for (const bad of [undefined, {}, { to: 5 }, { to: 81, how: 'fast' }, { to: '5', how: 'fast' }, { to: 5, how: 'toString' }, { to: 5, how: 'fast', more: 1 }, [], 'x']) expect(set(bad), JSON.stringify(bad)).toEqual({ ok: false, reason: 'invalid' })
    expect(set({ to: 30, how: 'fast' })).toEqual({ ok: true })
    expect(state.entities.get('T-1')!.properties.level).toBe(30)
    expect(state.events[0]).toMatchObject({ text: '{id} to {input.to | 0} %', params: { id: 'T-1', 'input.to | 0': '30' } })
    expect(carryOut(state, { type: 'command', entity: 'P-1', command: 'stop', inputs: { to: 1 } })).toEqual({ ok: false, reason: 'invalid' })
    const wrong = file()
    wrong.types.tank.commands = { set: { label: 'Fill to', inputs: { to: { label: 'Level', min: 9, max: 1 } }, set: { level: 'input.two' } } }
    expect(readModel(wrong).problems.join()).toMatch(/set\.level.*two/)
    expect(readModel(wrong).problems.length).toBeGreaterThanOrEqual(2)
  })

  it('adds up what a command has just set, whether or not the sum was asked for before', () => {
    const after = (look: boolean) => {
      const state = made((m) => {
        m.types.tank.commands = { set: { label: 'Fill', set: { level: '10', fill: "sum('tank.level')" } } }
        m.types.tank.properties!.fill = { label: 'All', initial: 0 }
      })
      const tank = state.entities.get('T-1')!
      if (look) expect(compile("sum('tank.level')")(state.scope(tank))).toBe(50)
      expect(carryOut(state, { type: 'command', entity: 'T-1', command: 'set' })).toEqual({ ok: true })
      return tank.properties.fill
    }
    expect([after(false), after(true)]).toEqual([10, 10])
  })

  it('what has a route goes along it, waits where it stops, and comes round', () => {
    const state = made()
    const cart = state.entities.get('C-1')!
    advance(state, 0.5)
    expect(cart).toMatchObject({ x: 5, z: 0, moving: true })
    advance(state, 0.6)
    expect(cart).toMatchObject({ x: 10, z: 0, properties: { load: 1 } })
    // 40 m at 10 a minute and half a minute's wait: one round takes 4.5 minutes.
    expect(pathOf(state.model.routes!.round).length).toBe(40)
    const at = { x: cart.x, along: cart.along }
    advance(state, 4.5)
    expect(cart.along % 40).toBeCloseTo(at.along % 40, 0)
    expect(cart.properties.load).toBe(2)
  })

  it('what goes round its route more than once in a step stays on it, and still stops', () => {
    const file = (route: object) => ({ id: 'r', title: 'R', places: [{ id: 'A', name: 'A', origin: [0, 0], size: [9, 9] }], types: { cart: { label: 'Cart', size: [1, 1, 1], speed: '60', properties: { load: { label: 'Load', initial: 0 } } } }, routes: { r: { place: 'A', ...route } }, entities: [{ id: 'C', type: 'cart', place: 'A', route: 'r' }] })
    const run = (route: object, minutes: number) => {
      const { model, problems } = readModel(file(route))
      expect(problems).toEqual([])
      const state = new TwinState(model!)
      prime(state)
      advance(state, minutes)
      return state.entities.get('C')!
    }
    // 30 m of a way of 1.4 m there and back: 21 rounds and 0.6 m.
    expect(run({ points: [[0, 0], [0.7, 0]] }, 0.5)).toMatchObject({ x: expect.closeTo(0.6), z: 0 })
    // A thousandth of that: no round is counted out, and it is still somewhere on it.
    const { x } = run({ points: [[0, 0], [0.0007, 0]] }, 0.5)
    expect(x).toBeGreaterThanOrEqual(0)
    expect(x).toBeLessThanOrEqual(0.0007)
    // 10 m round and 20 s at a stop 5 m on: 30 m a step would pass it by three times.
    const square = { loop: true, points: [[0, 0], [2.5, 0], [2.5, 2.5], [0, 2.5]], stops: [{ at: 2, minutes: '1', set: { load: 'load + 1' } }] }
    expect(run(square, 0.5)).toMatchObject({ x: 2.5, z: 2.5, properties: { load: 1 } })
    expect(run(square, 2)).toMatchObject({ x: 2.5, z: 2.5, properties: { load: 2 } })
  })
})

describe('the rules of a model', () => {
  it('tell once the cause has lasted, go on until it is over, and start afresh', () => {
    const state = made()
    const watch = new Watch(state.model)
    const tank = state.entities.get('T-1')!
    const look = (level: number, minutes = 1) => {
      state.clock += minutes
      tank.properties.level = level
      return watch.look(state).map((f) => f.id)
    }
    expect(look(50)).toEqual([])
    expect(look(10)).toEqual([])
    expect(look(10)).toEqual([])
    expect(look(10)).toEqual(['low:T-1'])
    // Hovering about the limit is still the same finding; over the line that ends it, it is gone.
    expect(look(25)).toEqual(['low:T-1'])
    expect(look(31)).toEqual([])
    expect(look(25)).toEqual([])
    expect(look(10)).toEqual([])
    // A dip that does not last is never told of.
    expect(look(40)).toEqual([])
    const kept = watch.read()
    look(10)
    look(10, 3)
    watch.write(kept)
    expect(look(10)).toEqual([])
  })
})

describe('where a figure is heading', () => {
  const line = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => ({ at: i, value: f(i) }))
  it('is followed to a limit where the readings bear it out, and not where they do not', () => {
    expect(minutesUntil(line(20, (i) => 100 - 2 * i), 0)).toBeCloseTo(31, 5)
    expect(minutesUntil(line(20, (i) => 100 + 2 * i), 0), 'going the other way').toBeNull()
    expect(minutesUntil(line(20, () => 50), 0), 'going nowhere').toBeNull()
    expect(minutesUntil(line(20, (i) => 50 + (i % 2 ? 10 : -10) - i * 0.05), 0), 'mostly noise').toBeNull()
    expect(minutesUntil(line(20, (i) => 100 - 0.01 * i), 0), 'further than the readings can say').toBeNull()
    expect(trendOf(line(3, (i) => i))).toBeNull()
    expect(trendOf([1, 2, 3, 4].map((value) => ({ at: 5, value })))).toBeNull()
  })
})

describe('a what-if', () => {
  it('runs the same twin forward twice from now, and leaves the twin itself alone', () => {
    const state = made()
    const before = state.capture()
    const answer = compare({
      minutes: 20,
      readings: 4,
      start(changed) {
        const run = state.fork()
        if (changed) run.levers = { demand: 4 }
        return { step: (m) => advance(run, m), read: () => ({ level: run.entities.get('T-1')!.properties.level as number }) }
      },
    })
    expect(answer.minutes).toEqual([0, 5, 10, 15, 20])
    expect(answer.baseline.level[0]).toBe(answer.scenario.level[0])
    expect(answer.baseline.level[4]).toBeGreaterThan(60)
    expect(answer.scenario.level[4]).toBeLessThan(20)
    expect(state.capture()).toEqual(before)
  })
})

describe('reports from a system of its own', () => {
  it('are read by a mapping: ids, codes, units, a flipped plan, times', () => {
    const message = { data: { rows: [{ code: 7, st: 2, t: '71.6', pos: { e: 1200, n: 3000, dir: 90 }, ts: 1_700_000_000 }, { st: 1 }, { code: 8, st: 9 }] } }
    expect(
      mapMessage(message, {
        items: 'data.rows',
        id: 'code',
        prefix: 'M-',
        type: 'machine',
        place: { path: 'st', names: { 2: 'North' } },
        pose: { x: 'pos.e', z: 'pos.n', heading: 'pos.dir', scale: 0.001, offset: [10, 0], flipZ: true },
        at: 'ts',
        properties: { state: { path: 'st', names: { 1: 'idle', 2: 'running' } }, celsius: { path: 't', scale: 5 / 9, offset: -160 / 9 }, raw: 't', missing: 'nope' },
      }),
    ).toEqual([
      { id: 'M-7', type: 'machine', place: 'North', pose: { x: 11.2, z: -3, heading: 90 }, at: 1_700_000_000_000, properties: { state: 'running', celsius: expect.closeTo(22, 5), raw: '71.6' } },
      { id: 'M-8', type: 'machine' },
    ])
    // An object of things by name, and own keys only.
    expect(mapMessage({ 'T-1': 5, 'T-2': { v: 6 } }, { items: '', id: '$key', properties: { level: 'value', v: 'v' } })).toEqual([{ id: 'T-1', properties: { level: 5 } }, { id: 'T-2', properties: { v: 6 } }])
    expect(mapMessage({ a: 1 }, { id: '__proto__.x' })).toEqual([])
  })

  it('say how fast a thing goes and how sure its position is, where the system does', () => {
    const at = { x: 'x', z: 'z' }
    expect(mapMessage({ id: 1, x: 100, z: 0, v: -2, acc: 50 }, { id: 'id', pose: { ...at, scale: 0.01, pace: { path: 'v', scale: 60 }, within: 'acc' } })).toEqual([{ id: '1', pose: { x: 1, z: 0, pace: 120, within: 0.5 } }])
    expect(mapMessage({ id: 1, lat: 0, lon: 0, v: 7, acc: 50 }, { id: 'id', pose: { lat: 'lat', lon: 'lon', origin: [0, 0], pace: 'v', within: 'acc' } })).toMatchObject([{ pose: { pace: 7, within: 50 } }])
    expect(mapMessage({ id: 1, x: 1, z: 0 }, { id: 'id', pose: { ...at, pace: 'v', within: 4 } })).toEqual([{ id: '1', pose: { x: 1, z: 0, within: 4 } }])
  })

  it('are read by where on the earth it is, wherever that is', () => {
    const pose = (lat: number, lon: number, north: number, origin: [number, number]) => (mapMessage({ id: 1, lat, lon, dir: 90 }, { id: 'id', pose: { lat: 'lat', lon: 'lon', heading: 'dir', origin, north } })[0] as { pose?: { x: number; z: number; y?: number; heading?: number } }).pose!
    // A minute of latitude is a nautical mile, near enough: here 1852.2 m.
    expect(pose(45 + 1 / 60, 9, 0, [45, 9])).toMatchObject({ x: expect.closeTo(0, 6), z: expect.closeTo(-1852.2, 0), heading: 90 })
    const east = pose(45, 9.001, 0, [45, 9])
    expect([east.x, east.z]).toEqual([expect.closeTo(78.85, 2), expect.closeTo(0, 2)])
    // The far side of the plan looks east: what goes east goes up it.
    const turned = pose(45, 9.001, 90, [45, 9])
    expect([turned.x, turned.z, turned.heading]).toEqual([expect.closeTo(0, 2), expect.closeTo(-78.85, 2), 180])
    // Over the line where the days meet.
    expect(pose(0, -179.999, 0, [0, 179.999]).x).toBeCloseTo(222.64, 1)
    expect(mapMessage({ id: 1, lat: 'x' }, { id: 'id', pose: { lat: 'lat', lon: 'lon', origin: [0, 0] } })).toEqual([{ id: '1' }])
  })

  it('are read by the figure they name, and by a list of tags', () => {
    const one = { id: 'dev', property: { name: 'what', value: 'v', names: { LVL: 'level' } } }
    expect(mapMessage([{ dev: 'T-1', what: 'LVL', v: 4 }, { dev: 'T-1', what: 'toString', v: 5 }], one)).toEqual([{ id: 'T-1', properties: { level: 4 } }, { id: 'T-1' }])
    const tags = { items: 'd', at: 't', tags: { name: 'n', value: 'v', of: { 'PLC1.DB4.W2': { id: 'T-1', property: 'level', scale: 0.1 }, 'PLC1.M0.1': { id: 'P-1', type: 'pump', property: 'on', names: { 0: false, 1: true } } } } }
    expect(mapMessage({ d: [{ n: 'PLC1.DB4.W2', v: '415', t: 1_700_000_000 }, { n: 'PLC1.M0.1', v: 1 }, { n: 'other', v: 1 }, { v: 1 }] }, tags)).toEqual([
      { id: 'T-1', properties: { level: 41.5 }, at: 1_700_000_000_000 },
      { id: 'P-1', type: 'pump', properties: { on: true } },
    ])
  })

  it('that are no reports are refused, saying why', () => {
    expect(patchProblem({ id: 'a', properties: { x: 1, y: null }, pose: { x: 1, z: 2 } })).toBeNull()
    for (const [bad, why] of [[null, 'object'], [{}, '"id"'], [{ id: 'a', properties: { x: {} } }, 'properties.x'], [{ id: 'a', pose: { x: 1 } }, 'pose'], [{ id: 'a', properties: { x: NaN } }, 'properties.x'], [{ id: 'a', at: 'now' }, '"at"']] as const) expect(patchProblem(bad)).toContain(why)
  })
})
