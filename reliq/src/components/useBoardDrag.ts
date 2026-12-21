import { useRef, useState, type PointerEvent } from 'react'
import { stages, type Stage } from '@/lib/requests'

type Gesture = {
  pointer: number
  x: number
  y: number
  body: HTMLElement
  top: number
  ticket?: number
  from: string
  mode?: 'scroll' | 'transfer'
}

function destination(event: PointerEvent<HTMLDivElement>, from: string) {
  const column = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-stage]')
  if (!column || !event.currentTarget.contains(column)) return
  return stages.find(stage => stage !== from && stage === column.dataset.stage)
}

export function useBoardDrag(move: (id: number, to: Stage) => void) {
  const gesture = useRef<Gesture | null>(null)
  const preview = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<Stage>()
  const [moving, setMoving] = useState<number>()

  function start(e: PointerEvent<HTMLDivElement>) {
    // Touch screens use native two-axis scrolling and the stage menu.
    if (!e.isPrimary || e.button !== 0 || e.pointerType === 'touch') return
    const target = e.target as Element
    if (target.closest('select, label, button, input, textarea, a')) return
    const column = target.closest<HTMLElement>('[data-stage]')
    const body = column?.querySelector<HTMLElement>('.column-body')
    if (!body || !column?.dataset.stage) return
    const id = target.closest<HTMLElement>('[data-ticket]')?.dataset.ticket
    gesture.current = {
      pointer: e.pointerId, x: e.clientX, y: e.clientY, body, top: body.scrollTop,
      ticket: id ? Number(id) : undefined, from: column.dataset.stage,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function update(e: PointerEvent<HTMLDivElement>) {
    const drag = gesture.current
    if (!drag || drag.pointer !== e.pointerId) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    // Lock the gesture once so a diagonal scroll cannot change a ticket's stage.
    if (!drag.mode) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return
      drag.mode = drag.ticket !== undefined && Math.abs(dx) > Math.abs(dy) ? 'transfer' : 'scroll'
      e.currentTarget.dataset.dragging = 'true'
      if (drag.mode === 'transfer') setMoving(drag.ticket)
    }
    if (drag.mode === 'scroll') {
      drag.body.scrollTop = drag.top - dy
      return
    }
    if (preview.current) preview.current.style.transform = `translate(${e.clientX + 10}px,${e.clientY + 10}px)`
    setHover(destination(e, drag.from))
  }

  function finish(e: PointerEvent<HTMLDivElement>) {
    const drag = gesture.current
    if (!drag || drag.pointer !== e.pointerId) return
    gesture.current = null
    delete e.currentTarget.dataset.dragging
    setMoving(undefined)
    setHover(undefined)
    if (e.type !== 'pointerup' || drag.mode !== 'transfer' || drag.ticket === undefined) return
    const to = destination(e, drag.from)
    if (to) move(drag.ticket, to)
  }

  return { preview, moving, hover, handlers: {
    onPointerDown: start, onPointerMove: update, onPointerUp: finish,
    onPointerCancel: finish, onLostPointerCapture: finish,
  } }
}
