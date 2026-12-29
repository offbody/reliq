import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { Map } from 'maplibre-gl'

type Props = {
  map: Map
  coordinates: [number, number]
  kind: 'rail' | 'infra'
  children: ReactNode
}

// Keep map movement out of React's render cycle. Only the wrapper moves.
export function MapAnchor({ map, coordinates, kind, children }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = ref.current!
    const canvas = map.getCanvas()
    let width = canvas.clientWidth, height = canvas.clientHeight
    let lastRoom = 0
    const update = () => {
      const point = map.project(coordinates)
      const margin = Math.min(180, Math.max(132, (width - 32) / 2)) + 16
      const x = Math.min(Math.max(point.x, margin), width - margin)
      const y = Math.min(Math.max(point.y, 170), height - 28)
      const mobile = width <= 700
      const aboveRoom = y - (mobile ? 68 : 88)
      const belowRoom = height - y - (mobile ? 68 : 16)
      const below = mobile ? belowRoom > aboveRoom : y < (kind === 'infra' ? (height + 80) / 2 : 430)
      node.style.transform = `translate3d(${x}px,${y}px,0)`
      if (node.dataset.below !== String(below)) node.dataset.below = String(below)
      if (kind === 'infra' || mobile) {
        const offset = kind === 'infra' ? 56 : below ? 48 : 116
        const room = Math.max(mobile ? 120 : 168, Math.floor((below ? belowRoom : aboveRoom) - offset))
        if (lastRoom !== room) node.style.setProperty('--room', room + 'px')
        lastRoom = room
      }
    }
    const resize = () => {
      width = canvas.clientWidth
      height = canvas.clientHeight
      update()
    }
    update()
    map.on('move', update)
    map.on('resize', resize)
    return () => {
      map.off('move', update)
      map.off('resize', resize)
    }
  }, [map, coordinates, kind])
  return <div ref={ref} className={`map-anchor pointer-events-none absolute left-0 top-0 ${kind === 'infra' ? 'z-30' : 'z-20'}`} aria-live="polite">
    {children}
  </div>
}
