import { FONT, drawCube, memo, paint, rounded } from '../../../scene/materials'
import { CARRIERS } from '../data/catalog'
import type { CarrierId } from '../types'

function carrierMark(g: CanvasRenderingContext2D, id: CarrierId, x: number, y: number, s: number, color: string) {
  if (id === 'waretrack') {
    drawCube(g, x, y, s)
    return
  }
  g.fillStyle = color
  if (id === 'cargoviva') {
    // three speed bars
    for (let i = 0; i < 3; i++) {
      rounded(g, x - s + i * s * 0.22, y - s * 0.75 + i * s * 0.55, s * (1.9 - i * 0.45), s * 0.32, s * 0.08)
      g.fill()
    }
    return
  }
  // twin peaks
  g.beginPath()
  g.moveTo(x - s, y + s * 0.8)
  g.lineTo(x - s * 0.25, y - s * 0.8)
  g.lineTo(x + s * 0.15, y + s * 0.1)
  g.lineTo(x + s * 0.45, y - s * 0.35)
  g.lineTo(x + s, y + s * 0.8)
  g.closePath()
  g.fill()
  if (id === 'nordline') {
    g.fillStyle = '#f6f7fa'
    g.beginPath()
    g.moveTo(x - s * 0.5, y + s * 0.8)
    g.lineTo(x - s * 0.22, y + s * 0.05)
    g.lineTo(x + s * 0.02, y + s * 0.8)
    g.closePath()
    g.fill()
  }
}

/** Side of a trailer: 6.1 m × 2.55 m. */
export const trailerDecal = (id: CarrierId) =>
  memo(`trailer:${id}`, () => {
    const carrier = CARRIERS[id]
    return paint(1220, 510, (g) => {
    g.fillStyle = '#f5f6fa'
    g.fillRect(0, 0, 1220, 510)
    if (id === 'waretrack') {
      g.strokeStyle = carrier.color
      g.lineWidth = 14
      rounded(g, 150, 50, 1020, 410, 22)
      g.stroke()
      g.save()
      rounded(g, 150, 50, 1020, 410, 22)
      g.clip()
      g.fillStyle = carrier.color
      g.fillRect(150, 330, 1020, 140)
      g.restore()
      drawCube(g, 300, 205, 62)
      g.fillStyle = '#152046'
      g.font = `700 104px ${FONT}`
      g.textBaseline = 'middle'
      g.fillText(carrier.name, 400, 185)
      g.fillStyle = '#6f7ea8'
      g.font = `500 34px ${FONT}`
      g.fillText(carrier.tagline, 404, 262)
    } else {
      // swept colour band along the sill
      g.fillStyle = carrier.color
      g.beginPath()
      g.moveTo(0, 350)
      g.lineTo(820, 350)
      g.lineTo(930, 240)
      g.lineTo(1220, 240)
      g.lineTo(1220, 510)
      g.lineTo(0, 510)
      g.closePath()
      g.fill()
      if (id === 'cargoviva') {
        g.fillStyle = '#ffffff'
        g.fillRect(0, 372, 1220, 12)
      }
      carrierMark(g, id, 170, 180, 70, carrier.color)
      g.fillStyle = id === 'bluepeak' ? carrier.color : '#1a2440'
      if (id === 'nordline') g.fillStyle = '#0f6f6b'
      if (id === 'cargoviva') g.fillStyle = '#d7641a'
      g.font = `700 100px ${FONT}`
      g.textBaseline = 'middle'
      g.fillText(carrier.name, 280, 165)
      g.fillStyle = '#7a86a6'
      g.font = `500 32px ${FONT}`
      g.fillText(carrier.tagline, 284, 240)
    }
    })
  })
