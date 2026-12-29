import * as THREE from 'three'

/** Scene palette — bright, cool and slightly lavender, like the reference. */
export const C = {
  blue: '#2f5cea',
  blueDark: '#2448c6',
  blueDeep: '#1b2f86',
  blueLight: '#5d88f6',
  navy: '#1d2f7c',
  wallLight: '#dde2ee',
  white: '#f5f6fa',
  ground: '#ebeef9',
  yard: '#e6eaf7',
  road: '#b3c1f0',
  lawn: '#d6efdf',
  yellow: '#f5b73a',
  tan: '#e8bb8c',
  tanDark: '#d6a474',
  wood: '#c7925a',
  tree: '#5fc58c',
  treeDark: '#49b078',
  trunk: '#9a6b4a',
  forkYellow: '#f8b62a',
  dark: '#1f2535',
  tyre: '#232733',
  glass: '#151b2d',
  interior: '#a4acc8',
  steel: '#aab2c6',
  teal: '#17a79d',
}

/* ---------------------------------------------------------------- */
/*  Canvas helpers                                                    */
/* ---------------------------------------------------------------- */
function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!] as const
}

function toTexture(c: HTMLCanvasElement, repeat = false) {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

export const FONT = '"Inter Variable", Inter, system-ui, sans-serif'

/** The WareTrack cube mark, drawn around (cx, cy) with half-width r. */
export function drawCube(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, top = '#6b93ff', left = '#2f5cea', right = '#1e3fb8') {
  const h = r * 0.58
  const face = (pts: number[][], fill: string) => {
    g.beginPath()
    pts.forEach(([x, y], i) => (i ? g.lineTo(cx + x, cy + y) : g.moveTo(cx + x, cy + y)))
    g.closePath()
    g.fillStyle = fill
    g.fill()
  }
  face([[0, -r], [r, -r + h], [0, -r + 2 * h], [-r, -r + h]], top)
  face([[-r, -r + h], [0, -r + 2 * h], [0, r], [-r, r - h]], left)
  face([[r, -r + h], [0, -r + 2 * h], [0, r], [r, r - h]], right)
  // little lid flap, as in the product mark
  face([[-r * 0.42, -r + h * 1.42], [0, -r + 2 * h * 0.92], [0, -r + 2 * h * 0.92 + r * 0.42], [-r * 0.42, -r + h * 1.42 + r * 0.42]], 'rgba(255,255,255,0.28)')
}

export function rounded(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
}

/* ---------------------------------------------------------------- */
/*  Repeating surface textures                                        */
/* ---------------------------------------------------------------- */
/** Corrugated cladding: soft vertical ribs, multiplied over the base colour. */
function ribTexture(strength: number) {
  const [c, g] = canvas(64, 8)
  const grad = g.createLinearGradient(0, 0, 64, 0)
  const lo = Math.round(255 * (1 - strength))
  grad.addColorStop(0, `rgb(${lo},${lo},${lo + 6})`)
  grad.addColorStop(0.16, '#ffffff')
  grad.addColorStop(0.8, '#ffffff')
  grad.addColorStop(1, `rgb(${lo},${lo},${lo + 6})`)
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 8)
  return toTexture(c, true)
}

/** Insulated panels: flat faces with a thin seam every repeat. */
function panelTexture() {
  const [c, g] = canvas(128, 8)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 128, 8)
  g.fillStyle = '#c9cfe0'
  g.fillRect(0, 0, 3, 8)
  return toTexture(c, true)
}

/** City block façade: a grid of blue windows on a pale wall. One repeat = one bay × one floor. */
function windowTexture() {
  const [c, g] = canvas(64, 64)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 64, 64)
  g.fillStyle = '#7f9df2'
  rounded(g, 16, 14, 32, 34, 3)
  g.fill()
  return toTexture(c, true)
}

/** Glazed office front: blue glass with white mullions. */
function curtainTexture() {
  const [c, g] = canvas(64, 64)
  g.fillStyle = '#4a7af0'
  g.fillRect(0, 0, 64, 64)
  g.fillStyle = '#6f97f7'
  g.fillRect(4, 4, 56, 26)
  g.strokeStyle = '#dbe5ff'
  g.lineWidth = 4
  g.strokeRect(0, 0, 64, 64)
  return toTexture(c, true)
}

const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, ...p })

let cache: ReturnType<typeof create> | null = null

function create() {
  const rib = ribTexture(0.2)
  const ribSoft = ribTexture(0.1)
  const panel = panelTexture()
  const slat = ribTexture(0.14)
  slat.center.set(0.5, 0.5)
  slat.rotation = Math.PI / 2
  return {
    /** Vertex-coloured material shared by every merged model. */
    vc: std({ vertexColors: true }),
    blueRib: std({ color: C.blue, map: rib }),
    blueRibDark: std({ color: C.blueDark, map: rib }),
    roofRib: std({ color: '#3464ee', map: rib }),
    lightRib: std({ color: C.wallLight, map: ribSoft }),
    whitePanel: std({ color: '#f1f3f9', map: panel }),
    greyPanel: std({ color: '#e3e7f1', map: panel }),
    greyRib: std({ color: '#dfe3ee', map: ribSoft }),
    shedRoof: std({ color: '#cdd4e6', map: ribSoft }),
    sidewalk: std({ color: '#f4f6fc', roughness: 1 }),
    blue: std({ color: C.blue }),
    blueDarkFlat: std({ color: C.blueDark }),
    vcDark: std({ color: '#20263a' }),
    pocketFloor: std({ color: '#cdd3e4' }),
    glazing: std({ color: '#e6ecfa' }),
    skylight: std({ color: '#c6d4f4', roughness: 0.5 }),
    shutter: std({ color: '#d6dbe8', map: slat }),
    deck: std({ color: '#f1f3fa', roughness: 1 }),
    yellow: std({ color: C.yellow }),
    concrete: std({ color: '#f1f3f9' }),
    post: std({ color: '#aab4cf' }),
    navy: std({ color: C.navy }),
    white: std({ color: C.white }),
    roofFlat: std({ color: '#eceff8' }),
    interior: std({ color: C.interior, side: THREE.BackSide }),
    windows: std({ color: '#f3f5fb', map: windowTexture() }),
    curtain: std({ color: '#ffffff', map: curtainTexture(), roughness: 0.4 }),
    ground: std({ color: C.ground, roughness: 1 }),
    road: std({ color: C.road, roughness: 1 }),
    yard: std({ color: C.yard, roughness: 1 }),
    apronDark: std({ color: '#dbe1f4', roughness: 1 }),
    lawn: std({ color: C.lawn, roughness: 1 }),
    pad: std({ color: '#d3f1dc', roughness: 1 }),
    marks: std({ color: '#ffffff', roughness: 1 }),
    fence: new THREE.MeshStandardMaterial({ color: '#c9d2ea', transparent: true, opacity: 0.42, roughness: 1, side: THREE.DoubleSide, depthWrite: false }),
  }
}

export const mats = () => (cache ??= create())

/* ---------------------------------------------------------------- */
/*  Decals                                                            */
/* ---------------------------------------------------------------- */
const repaints: (() => void)[] = []

/** Paints a decal canvas now, and remembers how — so it can be redone once the brand font is in. */
export function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const [c, g] = canvas(w, h)
  draw(g)
  const tex = toTexture(c)
  repaints.push(() => {
    g.clearRect(0, 0, w, h)
    g.textAlign = 'start'
    draw(g)
    tex.needsUpdate = true
  })
  return tex
}

/** Redraws every text-bearing decal; call after web fonts finish loading. */
export const repaintDecals = () => repaints.forEach((r) => r())
const decalCache = new Map<string, THREE.Texture>()
export const memo = (key: string, make: () => THREE.Texture) => {
  let t = decalCache.get(key)
  if (!t) decalCache.set(key, (t = make()))
  return t
}

/** Roof mark: white disc with the cube, plus the site code. Transparent ground. */
export const roofDecal = (code: string) =>
  memo(`roof:${code}`, () => {
    return paint(512, 320, (g) => {
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.ellipse(256, 110, 130, 84, 0, 0, Math.PI * 2)
    g.fill()
    drawCube(g, 256, 108, 56)
    g.fillStyle = '#ffffff'
    g.font = `700 68px ${FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(code, 256, 262)
    })
  })

/** Wall plate: brand + site line. 3.6 m × 1.1 m. */
export const signDecal = (code: string, name: string) =>
  memo(`sign:${code}`, () => {
    return paint(720, 220, (g) => {
    g.fillStyle = '#f7f8fc'
    rounded(g, 0, 0, 720, 220, 26)
    g.fill()
    drawCube(g, 96, 110, 54)
    g.fillStyle = '#18224a'
    g.font = `700 78px ${FONT}`
    g.textBaseline = 'middle'
    g.fillText('WareTrack', 176, 86)
    g.fillStyle = '#3a63e6'
    g.font = `600 36px ${FONT}`
    g.fillText(`${code} · ${name}`, 180, 160)
    })
  })

/** Door tag: blue plate with the door number. */
export const tagDecal = (text: string) =>
  memo(`tag:${text}`, () => {
    return paint(128, 96, (g) => {
    g.fillStyle = '#2f5cea'
    rounded(g, 0, 0, 128, 96, 18)
    g.fill()
    g.fillStyle = '#ffffff'
    g.font = `700 56px ${FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(text, 64, 52)
    })
  })

/** Lettering for shipping containers. Transparent ground. */
export const letteringDecal = (text: string) =>
  memo(`text:${text}`, () => {
    return paint(1024, 256, (g) => {
    g.fillStyle = 'rgba(255,255,255,0.94)'
    g.font = `800 150px ${FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(text, 512, 132)
    })
  })

/** Soft radial glow used under a selected dock bay or route target. */
export const glowTexture = () =>
  memo('glow', () => {
    const [c, g] = canvas(256, 256)
    const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128)
    grad.addColorStop(0, 'rgba(61,110,255,0.55)')
    grad.addColorStop(0.5, 'rgba(61,110,255,0.2)')
    grad.addColorStop(1, 'rgba(61,110,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 256, 256)
    return toTexture(c)
  })

const decalMats = new Map<THREE.Texture, THREE.MeshStandardMaterial>()
/** Material for a decal texture; transparent ones sit just proud of the wall. */
export function decalMat(tex: THREE.Texture, transparent = false) {
  let m = decalMats.get(tex)
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.85,
      transparent,
      alphaTest: transparent ? 0.02 : 0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    decalMats.set(tex, m)
  }
  return m
}
