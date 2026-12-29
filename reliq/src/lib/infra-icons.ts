import type { Map as MapLibreMap, StyleImageInterface } from 'maplibre-gl'
import { INFRA_ENTITIES, infraLayerId, type InfraEntity, type InfraKind } from './infra-api'
import type { InfraAlert } from './requests'

// Phosphor Regular uses a 1/16 em stroke. Keep the same weight on a 24-unit grid.
const GLYPHS: Record<InfraKind, string> = {
  track: '<path d="M7 2.5v19M17 2.5v19M4 5h16M4 12h16M4 19h16"/>',
  switch: '<path d="M7.5 21.5V14C7.5 9 12 7 18 3M7.5 14C7.5 9 7 6 6 3M3 3h6M15 3h6"/>',
  signal: '<rect x="6.5" y="2" width="11" height="15" rx="5.5"/><path d="M12 17v5M7 22h10"/><g fill="currentColor" stroke="none"><circle cx="12" cy="7" r="1.4"/><circle cx="12" cy="12" r="1.4"/></g>',
  balise: '<path d="m12 2 7 7-7 7-7-7Z M4 19q8-6 16 0M7 22q5-4 10 0"/>',
  platform: '<rect x="2.5" y="5" width="19" height="9" rx="1.5"/><path d="M4 19h16M7 14v5M17 14v5"/>',
  tunnel: '<path d="M3 21v-9a9 9 0 0 1 18 0v9M7 21v-9a5 5 0 0 1 10 0v9"/>',
  bridge: '<path d="M2 8h20M4 5v9M20 5v9M7 19v-5M17 19v-5M2 19h20M7 14q5-6 10 0"/>',
  'track-circuit': '<path d="M6 12h12M8 5.5v13M16 5.5v13"/><circle cx="4" cy="12" r="2"/><circle cx="20" cy="12" r="2"/>',
  'axle-counter': '<path d="M2.5 15h19M6 7v5M18 7v5M12 2.5V12"/><circle cx="7" cy="18" r="3"/><circle cx="17" cy="18" r="3"/>',
}

const dotColors = { warning: '#e1ac00', broken: '#e6463c', review: '#4382eb' }
export const infraIconId = (kind: InfraKind, selected = false, alert?: InfraAlert) =>
  `reliq-infra-icon-${kind}${selected ? '-selected' : ''}${alert ? '-' + alert : ''}`

export function infraIconSvg(kind: InfraKind, color: string, size = 38) {
  const channels = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16))
  const tint = (base: number, amount: number) =>
    `rgb(${channels.map(c => Math.round(base + (c - base) * amount)).join(',')})`
  const inset = (size - 22) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 ${size} ${size}">
    <rect width="${size}" height="${size}" rx="${size === 40 ? 8 : 9}" fill="${tint(255, .28)}"/>
    <svg x="${inset}" y="${inset}" width="22" height="22" viewBox="0 0 24 24"
      fill="none" color="${tint(0, .18)}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[kind]}</svg>
  </svg>`
}

export function infraIconDataUri(kind: InfraKind, color: string, size?: number) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(infraIconSvg(kind, color, size))}`
}

function loadIcon(kind: InfraKind, color: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image(56, 56)
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`Unable to render ${kind} icon`))
    image.src = infraIconDataUri(kind, color)
  })
}

// Draw a shared 2x sprite for each variant. Only visible alert sprites
// animate, without changing geometry, symbol placement or React state.
function makeSprite(image: HTMLImageElement, border: string | null, dot: string | null,
  requestFrame: () => void): StyleImageInterface {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 56
  const ctx = canvas.getContext('2d', {willReadFrequently: true})!
  const draw = (phase: number) => {
    ctx.clearRect(0, 0, 56, 56)
    ctx.drawImage(image, 0, 0)
    if (border) {
      ctx.beginPath()
      ctx.roundRect(2, 2, 52, 52, 11)
      ctx.strokeStyle = border
      ctx.lineWidth = 4
      ctx.stroke()
    }
    if (dot) {
      ctx.beginPath()
      ctx.arc(45, 11, 9 + phase * 7, 0, Math.PI * 2)
      ctx.fillStyle = dot
      ctx.globalAlpha = .52 * (1 - phase)
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.beginPath()
      ctx.arc(45, 11, 7, 0, Math.PI * 2)
      ctx.lineWidth = 3
      ctx.strokeStyle = 'white'
      ctx.stroke()
      ctx.fill()
    }
    return ctx.getImageData(0, 0, 56, 56).data
  }
  const sprite: StyleImageInterface = { width: 56, height: 56, data: draw(0) }
  if (dot) {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let last = 0
    sprite.render = () => {
      if (reduced.matches || document.hidden) return false
      requestFrame()
      const now = performance.now()
      if (now - last < 80) return false
      last = now
      sprite.data = draw((now % 1600) / 1600)
      return true
    }
  }
  return sprite
}

export async function registerInfraMapIcons(map: MapLibreMap, active: () => boolean) {
  let timer: number | undefined
  const requestFrame = () => {
    if (timer !== undefined || !active()) return
    timer = window.setTimeout(() => {
      timer = undefined
      if (active() && !document.hidden) map.triggerRepaint()
    }, 90)
  }
  let removed = false
  map.once('remove', () => {
    removed = true
    window.clearTimeout(timer)
  })
  const images = new Map<InfraKind, HTMLImageElement>()
  await Promise.all(INFRA_ENTITIES.map(async ({ kind, color }) => {
    const id = infraIconId(kind)
    const image = await loadIcon(kind, color)
    if (removed) return
    images.set(kind, image)
    if (!map.hasImage(id)) map.addImage(id, image, { pixelRatio: 2 })
  }))

  // Keep the atlas small: create each selected/alert variant on its first use.
  const customized = new Set<InfraKind>()
  return (selected: InfraEntity | null, alerts: Map<InfraKind, Map<string, InfraAlert>>) => {
    for (const {kind, color} of INFRA_ENTITIES) {
      const states = alerts.get(kind)
      const selectedKey = selected?.kind === kind ? selected.key : undefined
      if (!states?.size && !selectedKey && !customized.has(kind)) continue
      const keys = new Set(states?.keys())
      if (selectedKey) keys.add(selectedKey)
      const variants: string[] = []
      for (const key of keys) {
        const alert = states?.get(key)
        const id = infraIconId(kind, key === selectedKey, alert)
        if (!map.hasImage(id)) {
          const sprite = makeSprite(images.get(kind)!, key === selectedKey ? color : null, alert ? dotColors[alert] : null, requestFrame)
          map.addImage(id, sprite, { pixelRatio: 2 })
        }
        variants.push(key, id)
      }
      const base = infraIconId(kind)
      map.setLayoutProperty(infraLayerId(kind, 'icon'), 'icon-image', variants.length ? ['match', ['get', 'infraKey'], ...variants, base] : base)
      if (variants.length) customized.add(kind)
      else customized.delete(kind)
    }
  }
}
