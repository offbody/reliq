import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MapPin, MagnifyingGlass as Search } from '@phosphor-icons/react'
import { Input } from '@/components/ui/input'
import { translations, type Language } from '@/lib/i18n'

export type Place = { id: string; place_name: string; center: [number, number]; bbox?: [number, number, number, number] }
const cache = new Map<string, Place[]>()
async function findPlaces(query: string, language: Language, signal?: AbortSignal): Promise<Place[]> {
  const key = `${language}:${query.trim().toLowerCase()}`
  if (cache.has(key)) return cache.get(key)!
  const response = await fetch(`https://api.maptiler.com/geocoding/${encodeURIComponent(query.trim())}.json?key=Nql6u8cRIJKqwcmN7dM6&language=${language}&limit=5&autocomplete=true`, { signal })
  if (!response.ok) throw new Error('Search unavailable')
  const data = await response.json() as { features: Place[] }
  cache.set(key, data.features)
  return data.features
}

export function PlaceSearch({ onSelect, language }: { onSelect: (place: Place) => void; language: Language }) {
  const copy = translations[language]
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<Place[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const request = useRef<AbortController | null>(null)
  const revision = useRef(0)

  useEffect(() => {
    if (query.trim().length < 2 || !open) return
    const controller = new AbortController()
    request.current = controller
    const current = ++revision.current
    const timer = window.setTimeout(async () => {
      setLoading(true)
      try {
        const result = await findPlaces(query, language, controller.signal)
        if (current !== revision.current || controller.signal.aborted) return
        setPlaces(result)
        setMessage(result.length ? '' : copy.noPlaces)
      } catch {
        if (!controller.signal.aborted) setMessage(copy.searchUnavailable)
      } finally {
        if (!controller.signal.aborted && current === revision.current) setLoading(false)
      }
    }, 400)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query, open, language, copy.noPlaces, copy.searchUnavailable])

  const choose = (place: Place) => {
    request.current?.abort()
    ++revision.current
    setQuery(place.place_name)
    setOpen(false)
    setLoading(false)
    onSelect(place)
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!query.trim()) return
    if (places.length) { choose(places[active >= 0 ? active : 0]); return }
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const current = ++revision.current
    setLoading(true)
    try {
      const result = await findPlaces(query, language, controller.signal)
      if (current !== revision.current || controller.signal.aborted) return
      if (result[0]) choose(result[0])
      else { setMessage(copy.noPlaces); setOpen(true) }
    } catch {
      if (!controller.signal.aborted) { setMessage(copy.searchUnavailable); setOpen(true) }
    } finally {
      if (current === revision.current) setLoading(false)
    }
  }
  return (
    <form onSubmit={submit} className="place-search relative w-full min-w-0" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}>
      <Search className="pointer-events-none absolute left-3.5 top-[14px] z-10 text-neutral-500" size={17} aria-hidden="true" />
      <Input role="combobox" aria-label={copy.searchLocation} aria-autocomplete="list" aria-expanded={open && query.trim().length >= 2} aria-controls="place-suggestions" aria-activedescendant={active >= 0 ? `place-${active}` : undefined}
        value={query} onFocus={() => setOpen(true)} onChange={(event) => { request.current?.abort(); ++revision.current; setQuery(event.target.value); setPlaces([]); setActive(-1); setMessage(''); setLoading(false); setOpen(true) }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') { setOpen(false); request.current?.abort(); setLoading(false) }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true); setActive((index) => places.length ? (index + (event.key === 'ArrowDown' ? 1 : -1) + places.length) % places.length : -1) }
        }}
        className="h-11 w-full rounded-xl border border-input bg-background/95 py-2 pl-11 pr-14 text-xs md:text-xs text-neutral-800  outline-none backdrop-blur-md placeholder:text-neutral-400 focus:border-neutral-400 focus:ring-2 focus:ring-neutral-900/10"
        placeholder={copy.searchPlaceholder} autoComplete="off" />
      <span className="pointer-events-none absolute right-3 top-[14px] text-[10px] text-neutral-400">{loading ? '…' : '↵'}</span>
      {open && query.trim().length >= 2 && <div className="absolute left-0 top-[52px] w-full overflow-hidden rounded-xl border border-neutral-200 bg-white ">
        <ul id="place-suggestions" role="listbox" aria-label={copy.suggestedPlaces} className="max-h-80 overflow-y-auto p-1">
          {places.map((place, index) => <li key={place.id} id={`place-${index}`} role="option" aria-selected={index === active}>
            <button type="button" tabIndex={-1} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(place)} className={`flex w-full items-start gap-3 rounded-lg p-3 text-left text-xs leading-5 ${index === active ? 'bg-neutral-100' : 'hover:bg-neutral-50'}`}>
              <MapPin size={15} className="mt-0.5 shrink-0 text-neutral-500" /><span>{place.place_name}</span>
            </button>
          </li>)}
        </ul>
        {!places.length && <p role="status" className="px-4 pb-3 pt-2 text-xs text-neutral-500">{loading || !message ? copy.searching : message}</p>}
        <p className="border-t border-neutral-100 px-4 py-2 text-[9px] text-neutral-400">{copy.searchHelp}</p>
      </div>}
    </form>
  )
}
