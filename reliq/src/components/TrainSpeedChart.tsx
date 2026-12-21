import { useEffect, useId, useState } from 'react'

type Reading = { timestamp: string; speed: number }
type Sample = { time: number; speed: number }
const windowMs = 5 * 60_000

function recentSamples(readings: Reading[], existing: Sample[]) {
  const byTime = new Map<number, number>()
  for (const reading of readings) {
    const time = Date.parse(reading.timestamp)
    if (Number.isFinite(time) && Number.isFinite(reading.speed) && reading.speed >= 0) {
      byTime.set(time, reading.speed)
    }
  }
  for (const sample of existing) byTime.set(sample.time, sample.speed)
  const sorted = [...byTime].sort(([a], [b]) => a - b)
  const cutoff = (sorted.at(-1)?.[0] ?? 0) - windowMs
  return sorted.filter(([time]) => time >= cutoff).map(([time, speed]) => ({ time, speed }))
}

export function TrainSpeedChart({ historyUrl, speed, timestamp }: Reading & { historyUrl: string }) {
  const id = useId()
  const [samples, setSamples] = useState(() => recentSamples([{ timestamp, speed }], []))

  useEffect(() => {
    setSamples((previous) => recentSamples([{ timestamp, speed }], previous))
  }, [timestamp, speed])

  useEffect(() => {
    const controller = new AbortController()
    async function loadHistory() {
      try {
        const response = await fetch(historyUrl, { signal: controller.signal })
        if (!response.ok) return
        const readings: Reading[] = await response.json()
        if (!controller.signal.aborted && Array.isArray(readings)) {
          setSamples((previous) => recentSamples(readings, previous))
        }
      } catch {
        // Live samples continue to populate the graph if historical fixes are unavailable.
      }
    }
    void loadHistory()
    return () => controller.abort()
  }, [historyUrl])

  const latest = samples.at(-1)
  const maxSpeed = Math.max(20, ...samples.map((sample) => sample.speed))
  const x = (time: number) => 207 - (latest!.time - time) / windowMs * 203
  const y = (value: number) => 72 - value / maxSpeed * 58
  const paths: { line: string; start: number; end: number }[] = []
  samples.forEach((sample, i) => {
    const px = x(sample.time), py = y(sample.speed)
    const prev = samples[i - 1]
    if (!prev || sample.time - prev.time > 60_000) {
      paths.push({ line: `M ${px} ${py}`, start: px, end: px })
    } else {
      const path = paths[paths.length - 1]
      const mid = (path.end + px) / 2
      path.line += ` C ${mid} ${y(prev.speed)} ${mid} ${py} ${px} ${py}`
      path.end = px
    }
  })

  return (
    <div className="mt-5 flex items-center gap-2 border-y border-slate-100 py-3">
      <div className="shrink-0">
        <p className="flex items-baseline gap-1 text-[30px] font-normal leading-tight tracking-[-0.05em] tabular-nums">
          {latest?.speed ?? '—'}<span className="text-xs tracking-normal">km/h</span>
        </p>
        <p className="mt-1 text-[11px] text-slate-500">Current speed</p>
      </div>
      <div className="relative h-20 min-w-0 flex-1">
        <svg viewBox="0 0 216 82" preserveAspectRatio="none" className="h-full w-full" role="img"
          aria-label={latest ? `Speed over the last 5 minutes. Latest reading — ${latest.speed} km/h` : 'No speed readings'}>
          <title>Speed over the last 5 minutes</title>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
              <stop stopColor="#ff790f" stopOpacity=".32" />
              <stop offset="1" stopColor="#ff790f" stopOpacity=".01" />
            </linearGradient>
          </defs>
          {paths.map(({ line, start, end }) => (
            <g key={start}>
              <path d={`${line} L ${end} 82 L ${start} 82 Z`} fill={`url(#${id})`} />
              <path d={line} fill="none" stroke="#ff790f" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
            </g>
          ))}
          {latest && <path d={`M 207 ${y(latest.speed)} V 82`} stroke="#ff790f" strokeOpacity=".3" vectorEffect="non-scaling-stroke" />}
        </svg>
        {latest && <span aria-hidden="true" className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#ff790f] bg-white"
          style={{ left: `${207 / 216 * 100}%`, top: `${y(latest.speed) / 82 * 100}%` }} />}
      </div>
    </div>
  )
}
