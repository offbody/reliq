import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { MapPin, MagnifyingGlass as Search, Train } from '@phosphor-icons/react'
import { Input } from '@/components/ui/input'
import { translations, type Language } from '@/lib/i18n'
import { infraLookup, rankInfra, searchInfra, searchInfraByCode, type InfraLayer, type InfraMatch } from '@/lib/infra-api'
import { infraIconDataUri } from '@/lib/infra-icons'
import { searchStations, type StationDirectory } from '@/lib/stations'

type Place = { id: string; place_name: string; center: [number, number]; bbox?: [number, number, number, number]; stationCode?: string }
export type SearchResult = Place | InfraMatch
const resultKey = (item: SearchResult) => 'entity' in item ? item.entity.key : item.id
const resultName = (item: SearchResult) => 'entity' in item ? item.entity.title : item.place_name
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

type Props = {
  onSelect: (result: SearchResult) => void
  language: Language
  infraLayers: InfraLayer[]
  stations: StationDirectory
  mobile: boolean
}

export function PlaceSearch({ onSelect, language, infraLayers, stations, mobile }: Props) {
  const copy = translations[language]
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<Place[]>([])
  const [open, setOpen] = useState(false)
  const [selectedKey, setSelectedKey] = useState('')
  const [remote, setRemote] = useState<InfraMatch[]>([])
  const [status, setStatus] = useState<'pending' | 'done' | 'failed'>('pending')
  const [submitPending, setSubmitPending] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const term = query.trim()
  const expanded = open && (term.length >= 2 || submitPending)
  // The map populates its layer cache progressively. Recheck local matches as
  // layers arrive without restarting the network debounce.
  const local = useMemo(() => expanded ? searchInfra(infraLayers, term) : [], [expanded, infraLayers, term])
  const stationMatches = useMemo(() => expanded ? searchStations(stations, term, language) : [], [stations, term, language, expanded])
  const isCode = !!infraLookup(term)
  const infra = rankInfra([...remote, ...local], term)
  const results: SearchResult[] = isCode ? [...infra, ...stationMatches, ...places] : [...stationMatches, ...infra, ...places]
  const active = results.findIndex(item => resultKey(item) === selectedKey)

  // Mobile keyboards can shrink the visual viewport without changing 100dvh.
  useEffect(() => {
    const viewport = window.visualViewport
    const toolbar = input.current?.closest<HTMLElement>('.map-toolbar')
    if (!mobile || !open || !viewport || !toolbar) return
    const sync = () => {
      const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
      toolbar.style.setProperty('--keyboard-height', `${covered}px`)
      toolbar.style.setProperty('--visible-height', `${viewport.height}px`)
    }
    sync()
    viewport.addEventListener('resize', sync)
    viewport.addEventListener('scroll', sync)
    return () => {
      viewport.removeEventListener('resize', sync)
      viewport.removeEventListener('scroll', sync)
      toolbar.style.removeProperty('--keyboard-height')
      toolbar.style.removeProperty('--visible-height')
    }
  }, [mobile, open])

  useEffect(() => {
    if (!expanded) return
    const controller = new AbortController()
    const {signal} = controller
    const timer = window.setTimeout(async () => {
      const timeout = AbortSignal.any([signal, AbortSignal.timeout(8000)])
      const tasks = await Promise.allSettled([
        findPlaces(term, language, timeout).then(data => { if (!signal.aborted) setPlaces(data) }),
        searchInfraByCode(term, timeout).then(data => { if (!signal.aborted) setRemote(data) }),
      ])
      if (!signal.aborted) setStatus(tasks.some(t => t.status === 'rejected') ? 'failed' : 'done')
    }, 350)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query, expanded, language])

  const reset = () => {
    setPlaces([])
    setRemote([])
    setStatus('pending')
    setSelectedKey('')
    setSubmitPending(false)
  }
  const close = () => {
    setOpen(false)
    reset()
  }
  const choose = (place: SearchResult) => {
    setQuery(resultName(place))
    close()
    input.current?.blur()
    onSelect(place)
  }
  useEffect(() => {
    if (active >= 0) document.getElementById(`place-${active}`)?.scrollIntoView({block:'nearest'})
  }, [active])
  const first = results[0]
  const waitingForCode = isCode && status === 'pending' &&
    (!first || !('entity' in first) || first.entity.title.toLowerCase().replace(/[\s-]/g, '') !== term.toLowerCase().replace(/[\s-]/g, ''))
  useEffect(() => {
    if (!submitPending) return
    if (first && !waitingForCode) choose(first)
    else if (status !== 'pending') setSubmitPending(false)
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!term) return
    if (active >= 0) return choose(results[active])
    if (first && !waitingForCode) return choose(first)
    setOpen(true)
    setSubmitPending(true)
  }
  return (
    <form onSubmit={submit} className="place-search relative w-full min-w-0" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) close() }}>
      <Search className="pointer-events-none absolute left-3.5 top-[14px] z-10 text-neutral-500" size={17} aria-hidden="true" />
      <Input ref={input} role="combobox" aria-label={copy.searchLocation} aria-autocomplete="list" aria-expanded={expanded} aria-controls="place-suggestions" aria-activedescendant={active >= 0 ? `place-${active}` : undefined}
        value={query} onFocus={() => setOpen(true)} onChange={(event) => { reset(); setQuery(event.target.value); setOpen(true) }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') close()
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setOpen(true)
            if (!results.length) return
            const next = event.key === 'ArrowDown' ? active + 1 : active < 0 ? -1 : active - 1
            setSelectedKey(resultKey(results[(next + results.length) % results.length]))
          }
        }}
        className="h-11 w-full rounded-xl border border-input bg-background/95 py-2 pl-11 pr-14 text-xs md:text-xs text-neutral-800  outline-none backdrop-blur-md placeholder:text-neutral-400 focus:border-neutral-400 focus:ring-2 focus:ring-neutral-900/10"
        placeholder={mobile ? copy.mobileSearchPlaceholder : copy.searchPlaceholder} autoComplete="off" />
      {expanded && <div className="search-results absolute left-0 top-12 w-full overflow-hidden rounded-lg border border-neutral-200 bg-white">
        <ul id="place-suggestions" role="listbox" aria-label={copy.suggestedPlaces} className="max-h-[min(20rem,50dvh)] overflow-y-auto p-1">
          {results.map((place, index) => <li key={resultKey(place)} id={`place-${index}`} role="option" aria-selected={index === active}>
            <button type="button" tabIndex={-1} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(place)} className={`flex w-full items-center gap-2 rounded-md p-2 text-left text-xs leading-5 ${index === active ? 'bg-neutral-100' : 'hover:bg-neutral-50'}`}>
              {'entity' in place ? <InfraSuggestion item={place} language={language} /> :
                place.stationCode ? <>
                  <Train size={18} className="mx-[3px] shrink-0 text-neutral-500" aria-hidden="true" />
                  <span className="min-w-0 truncate" title={place.place_name}>{place.place_name}</span>
                  <span className="shrink-0 text-neutral-500">{place.stationCode}</span>
                </> :
                <><MapPin size={16} className="mx-1 shrink-0 text-neutral-500" /><span>{place.place_name}</span></>}
            </button>
          </li>)}
        </ul>
        {!results.length && <p role="status" className="px-4 pb-3 pt-2 text-xs text-neutral-500">{status === 'pending' ? copy.searching : status === 'failed' ? copy.searchUnavailable : copy.noPlaces}</p>}
        <p className="border-t border-neutral-100 px-4 py-2 text-[9px] text-neutral-400">{copy.searchHelp}</p>
      </div>}
    </form>
  )
}

function InfraSuggestion({ item: {entity}, language }: { item: InfraMatch; language: Language }) {
  const kind = translations[language].infraKindSingle[entity.kind]
  const detail = entity.details.find(d => d.label === 'Description' || d.label === 'Railway km')?.value
  const description = `${kind} · ${detail || entity.identifier}`
  return <>
    <img className="shrink-0" width={24} height={24} alt="" src={infraIconDataUri(entity.kind, entity.color)} />
    <span className="min-w-0 truncate" title={`${entity.title} · ${description}`}>
      {entity.title}<span className="text-neutral-500"> · {description}</span>
    </span>
  </>
}
