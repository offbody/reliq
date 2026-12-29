import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import maplibregl, { type MapGeoJSONFeature } from 'maplibre-gl'
import { ArrowSquareOut as ArrowUpRight, Buildings as Building2, Compass, ArrowsOut as Expand,
  Crosshair as LocateFixed, MapPin, MapTrifold as MapPinned, Minus, Mountains as Mountain,
  Cursor as MousePointer2, Plus, ArrowCounterClockwise as RotateCcw, Path as Route,
  Scan as ScanLine, Stack as Layers, ArrowClockwise as RotateCw, Train as TrainFront,
  ArrowsClockwise as Clock3, X, Tabs } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { PlaceSearch, type SearchResult } from './components/PlaceSearch'
import { InfraInspector } from './components/InfraInspector'
import { MapAnchor } from './components/MapAnchor'
import { Board, RequestAction, RequestForm, RequestHistory, RequestNotice } from './components/Requests'
import { readTickets, currentCondition, infraAlerts, moveTicket, sameAsset, storageKey, type Asset, type Ticket, type TrainLocation, type RailTarget, type Coordinates } from './lib/requests'
import { DIGITRAFFIC_API, locateTicket, validPosition } from './lib/request-location'
import { loadStations, loadTrainRoute } from './lib/train-route'
import { buildStationDirectory } from './lib/stations'
import { LABEL_LANGUAGE, withLabelLanguage } from './lib/map-labels'
import { readSceneSettings, SETTINGS_KEY } from './lib/scene-settings'
import { courseBetween, LocomotiveMarker } from './lib/locomotive'
import { INFRA_ENTITIES, INFRA_HIT_LAYER_IDS, INFRA_LAYER_IDS, infraLayerId, infraSourceId,
  isInfraAreaKind, loadInfraData, type InfraEntity, type InfraKind, type InfraLayer } from './lib/infra-api'
import { infraIconDataUri, infraIconId, registerInfraMapIcons } from './lib/infra-icons'
import { translations, type Language } from './lib/i18n'

const INITIAL_CAMERA = { center: [24.9414, 60.1719] as [number, number], zoom: 12.7, pitch: 58, bearing: -17 }
const TERRAIN_SOURCE_ID = 'reliq-terrain-rgb-v2'
const SELECTED_SOURCE_ID = 'reliq-selected-rail'
const SELECTED_LAYER_ID = 'reliq-selected-rail-line'
const SELECTED_PULSE_LAYER_ID = 'reliq-selected-rail-pulse'
const TRAIN_SOURCE_ID = 'reliq-finland-live-trains'
const TRAIN_LAYER_ID = 'reliq-finland-live-trains-dot'
const TRAIN_ROUTE_SOURCE = 'trailo-train-route'
const TRAIN_ROUTE_LINE = 'trailo-train-route-line'
const TRAIN_ROUTE_PULSE = 'trailo-train-route-pulse'
const TRAIN_ROUTE_HIT = 'trailo-train-route-hit'
const TRAIN_SELECTION_ID = 'trailo-selected-train'
const TRAIN_PULSE_LAYER_ID = 'reliq-finland-live-trains-pulse'
const MAPTILER_TERRAIN_URL =
  'https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json?key=Nql6u8cRIJKqwcmN7dM6'
const RAIL_LAYERS = ['Railway', 'Railway dash', 'Transit', 'Transit tunnel']
type TrainMode = 'dot' | 'locomotive'
type InfraMode = 'point' | 'icon'
type InfraStatus =
  | { state: 'hidden' | 'zoom' | 'timeout' | 'error' }
  | { state: 'loading'; completed: number }
  | { state: 'ready'; completed: number; objects: number }

type LayerGroup = {
  id: string
  label: string
  description: string
  icon: typeof Route
  layers: string[]
}

const LAYER_GROUPS: LayerGroup[] = [
  { id: 'finland-trains', label: 'Train traffic', description: 'Finland · Digitraffic', icon: TrainFront, layers: [TRAIN_LAYER_ID, TRAIN_PULSE_LAYER_ID] },
  { id: 'infra-assets', label: 'Rail infrastructure', description: 'Fintraffic · Infra API', icon: MapPinned, layers: INFRA_LAYER_IDS },
  { id: 'rail', label: 'Railways', description: 'Tracks, tunnels, transit', icon: Route, layers: RAIL_LAYERS },
  { id: 'buildings', label: 'Buildings', description: '3D buildings', icon: Building2, layers: ['Building'] },
  { id: 'roads', label: 'Road network', description: 'Roads and bridges', icon: MapPinned, layers: ['Road network', 'Bridge', 'Pier'] },
  { id: 'labels', label: 'Labels', description: 'Cities and places', icon: ScanLine, layers: ['Place labels', 'Town labels', 'City labels', 'Capital city labels'] },
]

type SelectedRail = RailTarget & {
  identifier: string
  name: string
}

type TimeTableRow = {
  actualTime?: string
  commercialStop?: boolean
  differenceInMinutes?: number
  estimatedTime?: string
  liveEstimateTime?: string
  scheduledTime: string
  stationShortCode: string
  type: 'ARRIVAL' | 'DEPARTURE'
}

type TrainDetails = {
  commuterLineID?: string
  operatorShortCode?: string
  runningCurrently?: boolean
  timeTableRows: TimeTableRow[]
  trainCategory?: string
  trainNumber: number
  trainType?: string
}


type SelectedTrain = TrainLocation & {
  details?: TrainDetails
  loadingDetails: boolean
  detailsError?: boolean
  archived?: boolean
}

function railId(feature: MapGeoJSONFeature) {
  return 'MAP-' + (feature.id ?? JSON.stringify(feature.geometry).split('').reduce((n,c)=>Math.imul(n^c.charCodeAt(0),16777619)>>>0,2166136261))
}

function trainFix({accuracy, departureDate, isGpsLocation, location, speed, timestamp, trainNumber}: TrainLocation): TrainLocation {
  return {accuracy, departureDate, isGpsLocation, location, speed, timestamp, trainNumber}
}

function propertyOf(feature: MapGeoJSONFeature, key: string): string | undefined {
  const value = feature.properties?.[key]
  return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined
}

function formatRailKind(railwayClass: string, language: Language): string {
  if (language === 'ru') {
    if (railwayClass === 'rail') return 'Магистральная железная дорога'
    if (railwayClass === 'narrow_gauge') return 'Узкоколейная железная дорога'
    if (railwayClass === 'light_rail') return 'Легкорельсовая линия'
    if (railwayClass === 'tram') return 'Трамвайная линия'
    return 'Железнодорожный участок'
  }
  if (railwayClass === 'rail') return 'Mainline railway'
  if (railwayClass === 'narrow_gauge') return 'Narrow-gauge railway'
  if (railwayClass === 'light_rail') return 'Light rail'
  if (railwayClass === 'tram') return 'Tram line'
  return 'Railway section'
}

function selectionPulseGradient(phase: number) {
  return [
    'interpolate',
    ['linear'],
    ['%', ['+', ['line-progress'], phase], 1],
    0, '#FFA600',
    0.34, '#FFA600',
    0.43, '#53FFEB',
    0.5, '#53FFEB',
    0.57, '#53FFEB',
    0.66, '#FFA600',
    1, '#FFA600',
  ]
}

const trainClock = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Helsinki',
})
function formatTime(value?: string) {
  return value ? trainClock.format(new Date(value)) : '—'
}

const RequestBoard = memo(Board)

// Only this readout needs React updates while the camera follows a train.
const CameraReadout = memo(function CameraReadout({ map, title }: { map: maplibregl.Map | null; title: string }) {
  const [camera, setCamera] = useState({ zoom: INITIAL_CAMERA.zoom, pitch: INITIAL_CAMERA.pitch, longitude: INITIAL_CAMERA.center[0], latitude: INITIAL_CAMERA.center[1] })
  useEffect(() => {
    if (!map) return
    let timer: number | undefined
    const update = () => {
      timer = undefined
      const zoom = map.getZoom(), pitch = map.getPitch()
      const { lng: longitude, lat: latitude } = map.getCenter()
      setCamera(prev => prev.zoom.toFixed(1) === zoom.toFixed(1) && Math.round(prev.pitch) === Math.round(pitch)
        && prev.longitude.toFixed(4) === longitude.toFixed(4) && prev.latitude.toFixed(4) === latitude.toFixed(4)
        ? prev : { zoom, pitch, longitude, latitude })
    }
    const schedule = () => { timer ??= window.setTimeout(update, 200) }
    update()
    map.on('move', schedule)
    return () => {
      map.off('move', schedule)
      window.clearTimeout(timer)
    }
  }, [map])
  return <div className="camera-readout" title={title}>
    <span>{camera.latitude.toFixed(4)}° N, {camera.longitude.toFixed(4)}° E</span>
    <span>Z {camera.zoom.toFixed(1)} / {Math.round(camera.pitch)}°</span>
  </div>
})

const InfraLegend = memo(function InfraLegend({ language }: { language: Language }) {
  const copy = translations[language]
  return (
    <aside className="infra-legend" aria-labelledby="infra-legend-title">
      <p id="infra-legend-title">{copy.infraLegend}</p>
      <ul>
        {INFRA_ENTITIES.map(({ kind, color }) => (
          <li key={kind}>
            <img src={infraIconDataUri(kind, color)} width={24} height={24} alt="" />
            {copy.infraKinds[kind]}
          </li>
        ))}
      </ul>
    </aside>
  )
})

function formatCoordinates([longitude, latitude]: [number, number]) {
  return `${latitude.toFixed(4)}° N, ${longitude.toFixed(4)}° E`
}

function getRouteStops(details: TrainDetails | undefined, stationNames: Map<string, string>, language: Language) {
  const copy = translations[language]
  const stops = details?.timeTableRows.filter((row) => row.commercialStop) ?? []
  const first = stops.find((row) => row.type === 'DEPARTURE') ?? stops[0]
  const last = [...stops].reverse().find((row) => row.type === 'ARRIVAL') ?? stops.at(-1)
  return {
    destination: last ? stationNames.get(last.stationShortCode) ?? last.stationShortCode : copy.destinationPending,
    destinationTime: formatTime(last?.liveEstimateTime ?? last?.estimatedTime ?? last?.scheduledTime),
    origin: first ? stationNames.get(first.stationShortCode) ?? first.stationShortCode : copy.routePending,
    originTime: formatTime(first?.actualTime ?? first?.scheduledTime),
    stops,
  }
}

export function App() {
  const mapContainer = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const [initialSettings] = useState(readSceneSettings)
  const [ready, setReady] = useState(false)
  const [mapError, setMapError] = useState<string | null>(null)
  const [terrainEnabled, setTerrainEnabled] = useState(initialSettings.terrainEnabled)
  const [savedLayers, setLayers] = useState(initialSettings.layers)
  const [selectedRail, setSelectedRail] = useState<SelectedRail | null>(null)
  const [selectedInfra, setSelectedInfra] = useState<InfraEntity | null>(null)
  const [selectedInfraCoordinates, setSelectedInfraCoordinates] = useState<[number, number] | null>(null)
  const [routeStatus, setRouteStatus] = useState('')
  const [selectedTrain, setSelectedTrain] = useState<SelectedTrain | null>(null)
  const [demoTrain, setDemoTrain] = useState<{asset: Asset; coordinates: Coordinates} | null>(null)
  const [mapTicket, setMapTicket] = useState<Ticket | null>(null)
  const layers = useMemo(() => {
    const show = selectedInfra ? 'infra-assets' : selectedRail ? 'rail' : selectedTrain ? 'finland-trains' : null
    return show && !savedLayers[show] ? {...savedLayers, [show]:true} : savedLayers
  }, [savedLayers, !!selectedInfra, !!selectedRail, !!selectedTrain])
  const [locationFailed, setLocationFailed] = useState(false)
  const selectRailRef = useRef<(rail: SelectedRail) => void>(() => {})
  const selectTrainRef = useRef<(fix: TrainLocation, archived: boolean) => void>(() => {})
  const liveTrainRef = useRef<(id: string) => TrainLocation | undefined>(() => undefined)
  const [stationDirectory, setStationDirectory] = useState(() => buildStationDirectory([]))
  const [trainFeedStatus, setTrainFeedStatus] = useState('Loading telemetry')
  const [infraStatus, setInfraStatus] = useState<InfraStatus>({ state: 'hidden' })
  const infraLayersRef = useRef(new Map<InfraKind, InfraLayer>())
  const searchLayers = useMemo(() => Array.from(infraLayersRef.current.values()), [infraStatus])
  const updateInfraIcons = useRef<Awaited<ReturnType<typeof registerInfraMapIcons>>>()
  const clearRailRef = useRef<() => void>(() => undefined)
  const [panelOpen, setPanelOpen] = useState(false)
  const [mobileLayout] = useState(() => window.matchMedia('(max-width: 700px)'))
  const [isMobile, setIsMobile] = useState(mobileLayout.matches)
  useEffect(() => {
    const updateLayout = () => setIsMobile(mobileLayout.matches)
    mobileLayout.addEventListener('change', updateLayout)
    return () => mobileLayout.removeEventListener('change', updateLayout)
  }, [mobileLayout])
  const panel = useRef<HTMLElement>(null)
  const layersButton = useRef<HTMLButtonElement>(null)
  const [autoRotate, setAutoRotate] = useState(initialSettings.autoRotate)
  const [followTrain, setFollowTrain] = useState(initialSettings.followTrain)
  const [settingsError, setSettingsError] = useState(false)
  const [trainMode, setTrainMode] = useState<TrainMode>(initialSettings.trainMode)
  const [infraMode, setInfraMode] = useState<InfraMode>(initialSettings.infraMode)
  const [language, setLanguage] = useState<Language>(initialSettings.language)
  const trainDisplay = useRef<TrainMode | 'hidden'>('hidden')
  const boardVisible = useRef(false)
  const syncAnimation = useRef<() => void>(() => {})
  const [screen, setScreen] = useState<'routes' | 'tasks'>(()=>location.hash==='#requests'?'tasks':'routes')
  const showOnMap = useCallback((ticket: Ticket) => {
    clearRailRef.current()
    setSelectedTrain(null)
    setLocationFailed(false)
    setCreatedId(undefined)
    setMapTicket(ticket)
    setScreen('routes')
    location.hash = 'routes'
  }, [])
  useEffect(()=>{
    const update=()=>{
      setRequestAsset(null)
      setPanelOpen(false)
      if (location.hash === '#requests') setMapTicket(null)
      setScreen(location.hash==='#requests'?'tasks':'routes')
    }
    window.addEventListener('hashchange',update)
    return ()=>window.removeEventListener('hashchange',update)
  },[])
  const [tickets,setTickets] = useState(readTickets)
  const alerts = useMemo(() => infraAlerts(tickets), [tickets])
  const assetTickets = useMemo(() => selectedInfra ? tickets.filter(t => sameAsset(t.asset, selectedInfra)) : [], [selectedInfra, tickets])
  const moveRequest = useCallback((id: number, stage: Ticket['stage']) => {
    const at = Date.now()
    setTickets(items => moveTicket(items, id, stage, at))
  }, [])
  const [requestAsset,setRequestAsset] = useState<Asset|null>(null)
  const [createdId,setCreatedId] = useState<number>()
  useEffect(() => {
    if (!createdId) return
    const timer = window.setTimeout(() => setCreatedId(undefined), 2300)
    return () => window.clearTimeout(timer)
  }, [createdId])
  const [focusId,setFocusId] = useState<number>()
  const [requestError,setRequestError] = useState(false)
  useEffect(() => {
    if (!locationFailed) return
    const timer = window.setTimeout(() => setLocationFailed(false), 4500)
    return () => window.clearTimeout(timer)
  }, [locationFailed])
  useEffect(()=>{
    try { localStorage.setItem(storageKey,JSON.stringify(tickets));setRequestError(false) }
    catch { setRequestError(true) }
  },[tickets])
  const [feedSettled, setFeedSettled] = useState(false)
  const [loadingDismissed, setLoadingDismissed] = useState(false)
  const [loadingSlow, setLoadingSlow] = useState(false)
  const selectedKey = useRef<string | null>(null)
  const cameraMode = useRef({ autoRotate, followTrain, active: true })
  const interaction = useRef({ held: false, resumeAt: 0 })
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timeout = window.setTimeout(() => setLoadingSlow(true), 15000)
    return () => clearTimeout(timeout)
  }, [])
  useEffect(() => {
    if (!selectedTrain || screen !== 'routes') return
    setNow(Date.now())
    const ticker = window.setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(ticker)
  }, [selectedTrain?.trainNumber, selectedTrain?.departureDate, screen])
  useEffect(() => {
    cameraMode.current = { autoRotate, followTrain, active: screen === 'routes' && !requestAsset }
    syncAnimation.current()
  }, [autoRotate, followTrain, screen,requestAsset])
  useEffect(() => {
    boardVisible.current = screen === 'tasks'
    syncAnimation.current()
    if (screen === 'routes') mapRef.current?.triggerRepaint()
  }, [screen])
  useEffect(() => {
    document.documentElement.lang = language
    document.title = translations[language].productTitle
  }, [language])
  useEffect(() => {
    selectedKey.current = selectedTrain ? `${selectedTrain.departureDate}/${selectedTrain.trainNumber}` : null
    syncAnimation.current()
    if (ready && mapRef.current?.getLayer(TRAIN_SELECTION_ID)) {
      mapRef.current.setFilter(TRAIN_SELECTION_ID, ['==', ['get', 'trainKey'], selectedKey.current ?? ''])
    }
  }, [selectedTrain?.trainNumber, selectedTrain?.departureDate, ready])

  useEffect(() => {
    if (!panelOpen) return
    const dismiss = (event: PointerEvent) => {
      const target = event.target as Node
      if (!panel.current?.contains(target) && !layersButton.current?.contains(target)) setPanelOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setPanelOpen(false); layersButton.current?.focus() }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [panelOpen])

  useEffect(() => {
    if (!mapContainer.current || mapRef.current) return
    setReady(false)

    const map = new maplibregl.Map({
      container: mapContainer.current,
      center: INITIAL_CAMERA.center,
      zoom: INITIAL_CAMERA.zoom,
      pitch: INITIAL_CAMERA.pitch,
      bearing: INITIAL_CAMERA.bearing,
      maxPitch: 85,
      minZoom: 3,
      maxZoom: 19,
      attributionControl: false,
      cooperativeGestures: false,
    })
    map.setStyle('/rail-control-style.json', {
      transformStyle: (_, style) => withLabelLanguage(style, initialSettings.language),
    })
    mapRef.current = map
    let pulseActive = false
    let disposed = false
    let trainRefreshTimer: number | null = null
    let feedRequest: AbortController | undefined
    let detailsRequest: AbortController | undefined
    let trainFrame = 0
    let lastTrainFrame = 0
    let lastCameraFrame = 0
    let lastPulseFrame = 0
    let trainsDirty = true
    let animatingTrains = false
    const pauseCamera = () => {
      interaction.current.held = true
      interaction.current.resumeAt = Infinity
      map.stop()
    }
    const resumeCamera = () => {
      interaction.current.held = false
      interaction.current.resumeAt = performance.now() + 800
      syncAnimation.current()
    }
    const wheelCamera = () => { interaction.current.resumeAt = performance.now() + 1000 }
    map.getCanvas().addEventListener('pointerdown', pauseCamera)
    map.getCanvas().addEventListener('wheel', wheelCamera, { passive: true })
    map.getCanvas().addEventListener('keydown', wheelCamera)
    window.addEventListener('pointerup', resumeCamera)
    window.addEventListener('pointercancel', resumeCamera)
    window.addEventListener('blur', resumeCamera)
    type Motion = { train: TrainLocation; from: [number, number]; to: [number, number]; start: number; duration: number; heading: number }
    const motions = new Map<string, Motion>()
    liveTrainRef.current = id => motions.get(id.replace(' / ', '/'))?.train
    const models = new Map<string, LocomotiveMarker>()
    const positionAt = (motion: Motion, now: number): [number, number] => {
      if (now >= motion.start + motion.duration || motion.from === motion.to) return motion.to
      const t = Math.min(1, Math.max(0, (now - motion.start) / motion.duration))
      return [motion.from[0] + (motion.to[0] - motion.from[0]) * t, motion.from[1] + (motion.to[1] - motion.from[1]) * t]
    }
    // Keep every fix for selection and tracking, but only tile points near the
    // viewport. A padded edge lets markers enter during pans before the next tick.
    let published = new Map<string, [number, number]>()
    const updateTrains = (now: number) => {
      const mode = trainDisplay.current
      trainsDirty = false
      animatingTrains = false
      if (mode === 'hidden') {
        for (const marker of models.values()) marker.remove()
        models.clear()
        return
      }
      const visible = new Map<string, [number, number]>()
      const bounds = map.getBounds()
      const padX = Math.max(.001, (bounds.getEast() - bounds.getWest()) * .25)
      const padY = Math.max(.001, (bounds.getNorth() - bounds.getSouth()) * .25)
      const west = bounds.getWest() - padX, east = bounds.getEast() + padX
      const south = bounds.getSouth() - padY, north = bounds.getNorth() + padY
      const bearing = map.getBearing(), pitch = map.getPitch(), zoom = map.getZoom()
      // Avoid retiling the whole source for movement smaller than a fraction
      // of a pixel. Compare against the last published location, not the last tick.
      const threshold = 0.25 * 360 / (512 * 2 ** zoom)
      const latThreshold = threshold * Math.cos(map.getCenter().lat * Math.PI / 180)
      let changed = false
      for (const [key, motion] of motions) {
        const { from, to } = motion
        if (Math.max(from[1], to[1]) < south || Math.min(from[1], to[1]) > north) continue
        if (west > -180 && east < 180 && east >= west &&
          (Math.max(from[0], to[0]) < west || Math.min(from[0], to[0]) > east)) continue
        const moving = from !== to && now < motion.start + motion.duration
        if (moving) animatingTrains = true
        const position = positionAt(motion, now)
        if (mode === 'dot') {
          if (position[1] < south || position[1] > north) continue
          if (west > -180 && east < 180 && east >= west && (position[0] < west || position[0] > east)) continue
          const previous = published.get(key)
          if (!previous || (moving
            ? Math.abs(previous[0] - position[0]) >= threshold || Math.abs(previous[1] - position[1]) >= latThreshold
            : previous[0] !== position[0] || previous[1] !== position[1])) changed = true
          visible.set(key, position)
        } else if (mode === 'locomotive' && bounds.contains(position)) {
          visible.set(key, position)
          let marker = models.get(key)
          if (!marker) {
            marker = new LocomotiveMarker(map, `Train FI-${motion.train.trainNumber}`, position, () => {
              const current = motions.get(key)
              if (current) selectTrain(current.train)
            })
            models.set(key, marker)
          }
          marker.update(position, motion.heading - bearing, pitch, zoom)
          marker.setSelected(key === selectedKey.current)
        }
      }
      for (const [key, marker] of models) {
        if (mode !== 'locomotive' || !visible.has(key)) { marker.remove(); models.delete(key) }
      }
      if (mode !== 'dot' || (!changed && published.size === visible.size)) return
      published = visible
      const source = map.getSource(TRAIN_SOURCE_ID) as maplibregl.GeoJSONSource
      // Only the key and position cross the worker boundary. The latest
      // telemetry stays in motions, including when a train is stationary.
      source.setData({ type: 'FeatureCollection', features: Array.from(visible, ([key, coordinates]) => ({
        type: 'Feature', geometry: { type: 'Point', coordinates }, properties: { trainKey: key },
      })) })
    }
    const drawTrains = (now: number) => {
      // jumpTo fires move synchronously. Keep this frame marked as pending
      // until it finishes so the listener cannot start a second loop.
      if (disposed || boardVisible.current || document.hidden) {
        trainFrame = 0
        return
      }
      if (pulseActive && now - lastPulseFrame >= 50) {
        lastPulseFrame = now
        map.setPaintProperty(SELECTED_PULSE_LAYER_ID, 'line-gradient', selectionPulseGradient((now % 1800) / 1800) as never)
      }
      const elapsed = Math.min(64, now - lastCameraFrame)
      lastCameraFrame = now
      const ramp = Math.min(1, Math.max(0, (now - interaction.current.resumeAt) / 1200))
      const camera = cameraMode.current
      const follow = camera.followTrain && selectedKey.current ? motions.get(selectedKey.current) : undefined
      let movingCamera = camera.active && !interaction.current.held && !!(camera.autoRotate || follow)
      if (movingCamera && ramp > 0 && !map.isMoving()) {
        const target = follow ? positionAt(follow, now) : null
        const center = map.getCenter()
        const fraction = 1 - Math.exp(-elapsed / 450 * ramp)
        const tracking = target && (Math.abs(target[0] - center.lng) > 1e-10 || Math.abs(target[1] - center.lat) > 1e-10)
        movingCamera = camera.autoRotate || !!tracking
        if (movingCamera) map.jumpTo({
          ...(target ? { center: [center.lng + (target[0] - center.lng) * fraction, center.lat + (target[1] - center.lat) * fraction] as [number, number] } : {}),
          bearing: map.getBearing() + (camera.autoRotate ? elapsed * 0.001 * ramp : 0),
        })
      }
      // Scale-aware refresh: subpixel movement needs fewer updates at country zoom.
      const interval = map.getZoom() < 8 ? 100 : map.getZoom() < 12 ? 50 : 33
      if (now - lastTrainFrame >= interval && (trainsDirty || animatingTrains)) {
        lastTrainFrame = now
        updateTrains(now)
      }
      trainFrame = movingCamera || pulseActive || trainsDirty || animatingTrains ? requestAnimationFrame(drawTrains) : 0
    }
    // Let the loop sleep between fixes when no marker or camera is moving.
    const syncFrames = () => {
      trainsDirty = true
      if (boardVisible.current || document.hidden) {
        cancelAnimationFrame(trainFrame)
        trainFrame = 0
      } else if (!trainFrame && !disposed) {
        lastTrainFrame = 0
        lastCameraFrame = performance.now()
        trainFrame = requestAnimationFrame(drawTrains)
      }
    }

    clearRailRef.current = () => {
      detailsRequest?.abort()
      if (pulseActive) {
        pulseActive = false
        const source = map.getSource(SELECTED_SOURCE_ID) as maplibregl.GeoJSONSource | undefined
        source?.setData({ type: 'FeatureCollection', features: [] })
      }
      setSelectedRail(null)
      setDemoTrain(null)
      setSelectedInfra(null)
      setSelectedInfraCoordinates(null)
    }

    selectRailRef.current = rail => {
      clearRailRef.current()
      setSelectedTrain(null)
      setSelectedRail(rail)
      const source = map.getSource(SELECTED_SOURCE_ID) as maplibregl.GeoJSONSource
      source.setData({ type: 'Feature', geometry: rail.geometry, properties: {} })
      pulseActive = true
      syncFrames()
    }

    const refreshTrainLocations = async () => {
      if (disposed || feedRequest) return
      feedRequest = new AbortController()
      const timeout = window.setTimeout(() => feedRequest?.abort(), 15000)
      try {
        const response = await fetch(`${DIGITRAFFIC_API}/train-locations/latest`, {signal: feedRequest.signal})
        if (!response.ok) throw new Error(`Digitraffic responded ${response.status}`)
        const locations = (await response.json()) as TrainLocation[]
        if (disposed) return
        const now = performance.now()
        const keys = new Set<string>()
        locations.forEach((train) => {
          const key = `${train.departureDate}/${train.trainNumber}`
          keys.add(key)
          const previous = motions.get(key)
          if (previous?.train.timestamp === train.timestamp) return
          const from = previous ? positionAt(previous, now) : train.location.coordinates
          const to = train.location.coordinates
          const meters = from[0] === to[0] && from[1] === to[1] ? 0
            : new maplibregl.LngLat(...from).distanceTo(new maplibregl.LngLat(...to))
          const speed = Math.max(train.speed, previous?.train.speed ?? 0) / 3.6
          // Interpolate only between measured positions. Do not predict beyond the GPS fix.
          const duration = previous ? Math.min(15_000, Math.max(8_000, speed > 0 ? meters / speed * 1000 : 15_000)) : 1
          const lastFix = previous?.train.location.coordinates
          const heading = lastFix && (lastFix === from ? meters : new maplibregl.LngLat(...lastFix).distanceTo(new maplibregl.LngLat(...to))) > 3
            ? courseBetween(lastFix, to) : previous?.heading ?? 0
          motions.set(key, { train, from: meters === 0 ? to : from, to, start: now, duration, heading })
        })
        for (const key of motions.keys()) if (!keys.has(key)) motions.delete(key)
        syncAnimation.current()
        setSelectedTrain((current) => {
          if (!current) return current
          const train = motions.get(`${current.departureDate}/${current.trainNumber}`)?.train
          return train ? { ...current, ...train, archived:false } : current
        })
        setTrainFeedStatus(`Updated ${formatTime(locations[0]?.timestamp)}`)
      } catch {
        if (!disposed) setTrainFeedStatus('Digitraffic unavailable')
      } finally {
        window.clearTimeout(timeout)
        feedRequest = undefined
        if (!disposed) setFeedSettled(true)
      }
    }
    // Load GPS fixes alongside the basemap, after the StrictMode test mount.
    queueMicrotask(() => {
      if (disposed) return
      void refreshTrainLocations()
      trainRefreshTimer = window.setInterval(() => void refreshTrainLocations(), 15_000)
    })

    const loadTrainDetails = async (location: TrainLocation) => {
      const controller = new AbortController()
      detailsRequest = controller
      try {
        const response = await fetch(`${DIGITRAFFIC_API}/trains/${location.departureDate}/${location.trainNumber}`, {signal: controller.signal})
        if (!response.ok) throw new Error(`Digitraffic responded ${response.status}`)
        const [details] = (await response.json()) as TrainDetails[]
        if (disposed || controller.signal.aborted) return
        setSelectedTrain((current) => current?.trainNumber === location.trainNumber && current.departureDate === location.departureDate
          ? { ...current, details, loadingDetails: false }
          : current)
      } catch {
        if (!disposed && !controller.signal.aborted) setSelectedTrain((current) => current?.trainNumber === location.trainNumber && current.departureDate === location.departureDate
          ? { ...current, loadingDetails: false, detailsError: true }
          : current)
      }
    }

    const selectTrain = (location: TrainLocation, archived = false, focus = false) => {
      clearRailRef.current()
      selectedKey.current = `${location.departureDate}/${location.trainNumber}`
      interaction.current.resumeAt = performance.now() + 1000
      if (focus || cameraMode.current.followTrain) map.easeTo({ center: location.location.coordinates, zoom: Math.max(14, map.getZoom()), duration: 900 })
      setSelectedTrain({ ...location, archived, loadingDetails: true })
      void loadTrainDetails(location)
    }
    selectTrainRef.current = (fix, archived) => selectTrain(fix, archived, true)

    map.on('load', async () => {
      map.setLayoutProperty('Continent labels', 'text-font', ['Inter Medium', 'Noto Sans Medium'])
      if (!map.getSource(TERRAIN_SOURCE_ID)) {
        map.addSource(TERRAIN_SOURCE_ID, { type: 'raster-dem', url: MAPTILER_TERRAIN_URL, tileSize: 512 })
      }

      map.addSource(SELECTED_SOURCE_ID, {
        type: 'geojson',
        lineMetrics: true,
        data: { type: 'FeatureCollection', features: [] },
      })
      map.addLayer({
        id: SELECTED_LAYER_ID,
        type: 'line',
        source: SELECTED_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#FFA600', 'line-width': 6, 'line-opacity': 0.92 },
      })
      map.addLayer({
        id: SELECTED_PULSE_LAYER_ID,
        type: 'line',
        source: SELECTED_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-width': 3.2, 'line-gradient': selectionPulseGradient(0) as never },
      })
      map.addSource(TRAIN_ROUTE_SOURCE, { type: 'geojson', lineMetrics: true, data: { type: 'FeatureCollection', features: [] } })
      map.addLayer({ id: TRAIN_ROUTE_LINE, type: 'line', source: TRAIN_ROUTE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#FFA600', 'line-width': 5, 'line-opacity': 0.9 } })
      map.addLayer({ id: TRAIN_ROUTE_PULSE, type: 'line', source: TRAIN_ROUTE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-width': 2.4, 'line-gradient': selectionPulseGradient(0) as never } })
      map.addLayer({ id: TRAIN_ROUTE_HIT, type: 'line', source: TRAIN_ROUTE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#000000', 'line-width': 18, 'line-opacity': 0.01 } })
      const updateIcons = await registerInfraMapIcons(map, () => !disposed && !boardVisible.current)
      if (disposed) return
      updateInfraIcons.current = updateIcons
      // Keep terrain-draped geometry contiguous. Each intervening symbol or
      // circle would force another render-to-texture pass on every 3D frame.
      for (const definition of INFRA_ENTITIES) {
        const source = infraSourceId(definition.kind)
        const cached = infraLayersRef.current.get(definition.kind)
        map.addSource(source, { type: 'geojson', data: cached?.data ?? { type: 'FeatureCollection', features: [] } })
        if (isInfraAreaKind(definition.kind)) map.addLayer({
          id: infraLayerId(definition.kind, 'fill'), type: 'fill', source,
          paint: { 'fill-color': definition.color, 'fill-opacity': 0.14 },
        }, TRAIN_ROUTE_LINE)
        map.addLayer({
          id: infraLayerId(definition.kind, 'line'), type: 'line', source,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': definition.color,
            'line-width': ['interpolate', ['linear'], ['zoom'], 10, definition.kind === 'track' ? 1 : 1.5, 16, definition.kind === 'track' ? 3 : 4],
            'line-opacity': definition.kind === 'track' ? 0.72 : 0.9,
          },
        }, TRAIN_ROUTE_LINE)
      }
      for (const definition of INFRA_ENTITIES) {
        const source = infraSourceId(definition.kind)
        map.addLayer({
          id: infraLayerId(definition.kind, 'point'), type: 'circle', source,
          paint: {
            'circle-color': definition.color,
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 3, 16, 6],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 1.5,
          },
        })
        map.addLayer({
          id: infraLayerId(definition.kind, 'icon'), type: 'symbol', source,
          minzoom: 11,
          layout: {
            visibility: 'none',
            'icon-image': infraIconId(definition.kind),
            'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.78, 16, 1.08],
            'icon-allow-overlap': false,
            'icon-padding': 4,
            'icon-pitch-alignment': 'viewport',
            'icon-rotation-alignment': 'viewport',
            'symbol-placement': ['track', 'track-circuit'].includes(definition.kind) ? 'line' : 'point',
            'symbol-spacing': definition.kind === 'track' ? 220 : 150,
          },
        })
        map.addLayer({
          id: infraLayerId(definition.kind, 'label'), type: 'symbol', source,
          minzoom: definition.kind === 'track' ? 14 : 15,
          layout: {
            'text-field': ['step', ['zoom'], ['get', 'title'], 16, ['concat', ['get', 'title'], '\n', ['get', 'identifier']]],
            'text-font': ['Inter Medium', 'Noto Sans Medium'],
            'text-size': 10,
            'text-offset': [0, 1.1],
            'text-anchor': 'top',
            'text-allow-overlap': false,
          },
          paint: { 'text-color': '#334155', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
        })
      }
      // Draw live markers last, above infrastructure symbols, labels and routes.
      map.addSource(TRAIN_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      })
      map.addLayer({
        id: TRAIN_PULSE_LAYER_ID,
        type: 'circle',
        source: TRAIN_SOURCE_ID,
        paint: {
          'circle-pitch-scale': 'viewport',
          'circle-color': 'hsl(13, 100%, 72%)',
          'circle-opacity': 0.18,
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 6, 10, 12, 14, 18],
        },
      })
      map.addLayer({
        id: TRAIN_LAYER_ID,
        type: 'circle',
        source: TRAIN_SOURCE_ID,
        paint: {
          'circle-pitch-scale': 'viewport',
          'circle-color': 'hsl(13, 100%, 72%)',
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 3.5, 10, 5, 14, 7],
          'circle-stroke-color': 'hsl(215, 19%, 44%)',
          'circle-stroke-width': 1.6,
        },
      })
      map.addLayer({ id: TRAIN_SELECTION_ID, type: 'circle', source: TRAIN_SOURCE_ID,
        filter: ['==', ['get', 'trainKey'], ''],
        paint: { 'circle-pitch-scale': 'viewport', 'circle-radius': 13, 'circle-color': '#ffffff', 'circle-opacity': 0.15, 'circle-stroke-color': '#0f172a', 'circle-stroke-width': 2 } })
      map.getCanvas().style.cursor = 'default'
      syncAnimation.current = syncFrames
      map.on('move', syncFrames)
      document.addEventListener('visibilitychange', syncFrames)
      syncFrames()
      setReady(true)
    })
    map.on('error', (event) => {
      const message = event.error?.message
      if (message && !message.includes('Terrain')) setMapError(message)
    })
    map.on('click', (event) => {
      setMapTicket(null)
      setLocationFailed(false)
      if (!map.getLayer(TRAIN_LAYER_ID)) return
      // Use the visible halo as the hit target. At stations several can overlap.
      let train: TrainLocation | undefined
      let nearest = Infinity
      for (const hit of map.queryRenderedFeatures(event.point, { layers: [TRAIN_PULSE_LAYER_ID] })) {
        if (hit.geometry.type !== 'Point') continue
        const motion = motions.get(hit.properties.trainKey)
        if (!motion) continue
        const distance = event.point.distSqr(map.project(hit.geometry.coordinates as Coordinates))
        if (distance < nearest) {
          nearest = distance
          train = motion.train
        }
      }
      if (train) {
        selectTrain(train)
        return
      }
      const visibleRailLayers = RAIL_LAYERS.filter((layer) => map.getLayer(layer))
      const hitArea: [[number, number], [number, number]] = [
        [event.point.x - 8, event.point.y - 8],
        [event.point.x + 8, event.point.y + 8],
      ]
      const infraLayers = INFRA_HIT_LAYER_IDS.filter((layer) => map.getLayer(layer) && map.getLayoutProperty(layer, 'visibility') !== 'none')
      const hitLayers = [...infraLayers, ...visibleRailLayers]
      if (map.getLayer(TRAIN_ROUTE_HIT)) hitLayers.push(TRAIN_ROUTE_HIT)
      const hits = map.queryRenderedFeatures(hitArea, { layers: hitLayers })
      if (hits.some(hit => hit.layer.id === TRAIN_ROUTE_HIT)) return
      // An icon gets priority over intersecting tracks and adjacent line segments.
      const infraFeature = hits.find(hit => hit.layer.id.endsWith('-icon')) ??
        hits.find(hit => infraLayers.includes(hit.layer.id))
      const infraKey = infraFeature ? propertyOf(infraFeature, 'infraKey') : undefined
      const infraKind = infraFeature ? propertyOf(infraFeature, 'infraKind') as InfraKind : undefined
      const infraEntity = infraKey && infraKind ? infraLayersRef.current.get(infraKind)?.entities.get(infraKey)?.() : undefined
      if (infraEntity) {
        clearRailRef.current()
        setSelectedTrain(null)
        setSelectedInfra(infraEntity)
        setSelectedInfraCoordinates([event.lngLat.lng, event.lngLat.lat])
        return
      }
      const feature = hits.find(hit => visibleRailLayers.includes(hit.layer.id))
      if (!feature || (feature.geometry.type !== 'LineString' && feature.geometry.type !== 'MultiLineString')) {
        clearRailRef.current()
        setSelectedTrain(null)
        return
      }

      const name = propertyOf(feature, 'name') || propertyOf(feature, 'name:en') || 'Unnamed section'
      selectRailRef.current({ name, identifier:railId(feature), kind:propertyOf(feature, 'class') ?? '',
        coordinates:[event.lngLat.lng, event.lngLat.lat], geometry:feature.geometry })
    })
    // Delegated mouseenter/leave runs a separate hit test per listener.
    // Coalesce pointer events and query all interactive layers in one pass.
    const hoverLayers = [TRAIN_PULSE_LAYER_ID, TRAIN_ROUTE_HIT, ...INFRA_HIT_LAYER_IDS]
    let hoverFrame = 0
    let hoverPoint: maplibregl.Point
    let routeHovered = false
    const setHover = (pointer: boolean, route: boolean) => {
      const style = map.getCanvas().style
      const cursor = pointer ? 'pointer' : 'default'
      if (style.cursor !== cursor) style.cursor = cursor
      if (routeHovered === route) return
      routeHovered = route
      map.setPaintProperty(TRAIN_ROUTE_LINE, 'line-width', route ? 7 : 5)
      map.setPaintProperty(TRAIN_ROUTE_PULSE, 'line-width', route ? 3.2 : 2.4)
    }
    map.on('mousemove', event => {
      hoverPoint = event.point
      if (hoverFrame || !map.getLayer(TRAIN_LAYER_ID)) return
      hoverFrame = requestAnimationFrame(() => {
        hoverFrame = 0
        if (disposed || boardVisible.current) return
        const layers = hoverLayers.filter(id => map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none')
        const hits = map.queryRenderedFeatures(hoverPoint, { layers })
        const overTrain = hits.some(hit => hit.layer.id === TRAIN_PULSE_LAYER_ID)
        setHover(hits.length > 0, !overTrain && hits.some(hit => hit.layer.id === TRAIN_ROUTE_HIT))
      })
    })
    map.on('mouseout', () => {
      cancelAnimationFrame(hoverFrame)
      hoverFrame = 0
      setHover(false, false)
    })

    void loadStations()
      .then((stations) => {
        if (!disposed) setStationDirectory(buildStationDirectory(stations))
      })
      .catch(() => undefined)

    return () => {
      disposed = true
      feedRequest?.abort()
      detailsRequest?.abort()
      map.getCanvas().removeEventListener('pointerdown', pauseCamera)
      map.getCanvas().removeEventListener('wheel', wheelCamera)
      map.getCanvas().removeEventListener('keydown', wheelCamera)
      window.removeEventListener('pointerup', resumeCamera)
      window.removeEventListener('pointercancel', resumeCamera)
      window.removeEventListener('blur', resumeCamera)
      document.removeEventListener('visibilitychange', syncFrames)
      map.off('move', syncFrames)
      syncAnimation.current = () => {}
      updateInfraIcons.current = undefined
      cancelAnimationFrame(trainFrame)
      for (const marker of models.values()) marker.remove()
      if (trainRefreshTimer !== null) window.clearInterval(trainRefreshTimer)
      cancelAnimationFrame(hoverFrame)
      map.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const cache = infraLayersRef.current
    const clearLayer = (kind: InfraKind) => {
      if (!cache.delete(kind)) return
      map.getSource<maplibregl.GeoJSONSource>(infraSourceId(kind))?.setData({ type: 'FeatureCollection', features: [] })
    }
    const clearSources = () => cache.forEach((_, kind) => clearLayer(kind))
    if (!layers['infra-assets']) {
      clearSources()
      setInfraStatus({ state: 'hidden' })
      return
    }

    let controller: AbortController | undefined
    let timer: number | undefined
    let area: maplibregl.LngLatBounds | undefined
    let disposed = false
    let belowMinZoom = false
    let retryAfter = 0

    const refresh = async () => {
      if (disposed) return
      if (map.getZoom() < 10) {
        if (belowMinZoom) return
        belowMinZoom = true
        controller?.abort()
        area = undefined
        clearSources()
        setInfraStatus({ state: 'zoom' })
        return
      }
      belowMinZoom = false
      const bounds = map.getBounds()
      // Auto-rotation emits move continuously. Reuse even an in-flight area.
      if (area?.contains(bounds.getSouthWest()) && area.contains(bounds.getNorthEast()) && (!retryAfter || performance.now() < retryAfter)) return
      if (controller && !controller.signal.aborted && area?.contains(map.getCenter())) return
      retryAfter = 0

      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      const padX = Math.max(0.01, (bounds.getEast() - bounds.getWest()) * 0.45)
      const padY = Math.max(0.006, (bounds.getNorth() - bounds.getSouth()) * 0.45)
      area = new maplibregl.LngLatBounds(
        [bounds.getWest() - padX, bounds.getSouth() - padY],
        [bounds.getEast() + padX, bounds.getNorth() + padY],
      )
      const received = new Set<InfraKind>()
      setInfraStatus({ state: 'loading', completed: 0 })
      try {
        const { completed, objects, timedOut } = await loadInfraData(
          [area.getWest(), area.getSouth(), area.getEast(), area.getNorth()], signal,
          (layer, completed) => {
            const { kind } = layer
            received.add(kind)
            cache.set(kind, layer)
            // Responses received before map.load become the initial source data.
            map.getSource<maplibregl.GeoJSONSource>(infraSourceId(kind))?.setData(layer.data)
            setSelectedInfra(previous => previous?.kind === kind ? layer.entities.get(previous.key)?.() ?? previous : previous)
            setInfraStatus({ state: 'loading', completed })
          },
        )
        if (signal.aborted) return
        if (!completed) {
          retryAfter = performance.now() + 15_000
          setInfraStatus({ state: timedOut ? 'timeout' : 'error' })
          return
        }
        for (const kind of cache.keys()) if (!received.has(kind)) clearLayer(kind)
        setInfraStatus({ state: 'ready', completed, objects })
        const view = map.getBounds()
        if (!area.contains(view.getSouthWest()) || !area.contains(view.getNorthEast())) scheduleRefresh()
      } catch {
        if (!signal.aborted) {
          retryAfter = performance.now() + 15_000
          setInfraStatus({ state: 'error' })
        }
      } finally {
        if (!signal.aborted) controller = undefined
      }
    }

    const scheduleRefresh = () => {
      if (timer !== undefined) return
      timer = window.setTimeout(() => { timer = undefined; void refresh() }, 350)
    }
    map.on('move', scheduleRefresh)
    // Start alongside the basemap, skipping the discarded StrictMode mount.
    queueMicrotask(() => void refresh())
    return () => {
      disposed = true
      controller?.abort()
      window.clearTimeout(timer)
      map.off('move', scheduleRefresh)
    }
  }, [layers['infra-assets']])

  useEffect(() => {
    if (ready) mapRef.current?.setGlobalStateProperty(LABEL_LANGUAGE, language)
  }, [ready, language])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    if (!map.getSource(TERRAIN_SOURCE_ID)) return
    map.setTerrain(terrainEnabled ? { source: TERRAIN_SOURCE_ID, exaggeration: 1.25 } : null)
  }, [ready, terrainEnabled])

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ layers:savedLayers, terrainEnabled, autoRotate, followTrain, trainMode, infraMode, language }))
      setSettingsError(false)
    } catch { setSettingsError(true) }
  }, [savedLayers, terrainEnabled, autoRotate, followTrain, trainMode, infraMode, language])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    for (const group of LAYER_GROUPS.filter((group) => group.id !== 'finland-trains')) {
      for (const id of group.layers) {
        if (group.id === 'infra-assets' && (id.endsWith('-icon') || id.endsWith('-point'))) continue
        if (map.getLayer(id) && (map.getLayoutProperty(id, 'visibility') !== 'none') !== layers[group.id]) {
          map.setLayoutProperty(id, 'visibility', layers[group.id] ? 'visible' : 'none')
        }
      }
    }
  }, [ready, layers])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const infraVisible = layers['infra-assets']
    for (const definition of INFRA_ENTITIES) {
      const pointLayer = infraLayerId(definition.kind, 'point')
      const iconLayer = infraLayerId(definition.kind, 'icon')
      if (map.getLayer(pointLayer)) map.setLayoutProperty(pointLayer, 'visibility', infraVisible && infraMode === 'point' ? 'visible' : 'none')
      if (map.getLayer(iconLayer)) map.setLayoutProperty(iconLayer, 'visibility', infraVisible && infraMode === 'icon' ? 'visible' : 'none')
    }
  }, [ready, layers['infra-assets'], infraMode])

  useEffect(() => {
    const map = mapRef.current
    if (ready && map && infraMode === 'icon' && layers['infra-assets'] && screen === 'routes') {
      updateInfraIcons.current?.(selectedInfra, alerts)
    }
  }, [ready, infraMode, layers['infra-assets'], screen, selectedInfra, alerts])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const source = map.getSource(TRAIN_ROUTE_SOURCE) as maplibregl.GeoJSONSource | undefined
    if (!source) return
    setRouteStatus('')
    if (!selectedTrain?.details || !layers['finland-trains'] || !layers.rail) return
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 45000)
    let disposed = false
    let pulseTimer: number | null = null
    setRouteStatus('Loading route...')
    void loadTrainRoute(selectedTrain.details.timeTableRows.map((stop) => stop.stationShortCode), controller.signal)
      .then((route) => {
        if (disposed || controller.signal.aborted) return
        source.setData(route)
        setRouteStatus('Planned rail route / Infra API')
        // Updating a line gradient every animation frame is expensive on long
        // Infra API routes. Seven idle updates per second keep the flow legible,
        // while pausing during map interaction protects camera FPS.
        pulseTimer = window.setInterval(() => {
          if (document.hidden || boardVisible.current || map.isMoving() || !map.getLayer(TRAIN_ROUTE_PULSE)) return
          map.setPaintProperty(TRAIN_ROUTE_PULSE, 'line-gradient', selectionPulseGradient((performance.now() % 1800) / 1800) as never)
        }, 140)
      })
      .catch(() => { if (!disposed) setRouteStatus('Route geometry unavailable') })
      .finally(() => clearTimeout(timeout))
    return () => {
      disposed = true
      controller.abort()
      clearTimeout(timeout)
      if (pulseTimer !== null) window.clearInterval(pulseTimer)
      if (mapRef.current === map) source.setData({ type: 'FeatureCollection', features: [] })
    }
  }, [ready, selectedTrain?.details, selectedTrain?.trainNumber, selectedTrain?.departureDate, layers.rail, layers['finland-trains']])

  const trainsVisible = layers['finland-trains']
  useEffect(() => {
    trainDisplay.current = trainsVisible ? trainMode : 'hidden'
    syncAnimation.current()
    const map = mapRef.current
    if (!ready || !map) return
    for (const id of [TRAIN_LAYER_ID, TRAIN_PULSE_LAYER_ID]) {
      map.setLayoutProperty(id, 'visibility', trainsVisible && trainMode === 'dot' ? 'visible' : 'none')
    }
    map.setLayoutProperty(TRAIN_SELECTION_ID, 'visibility', trainsVisible && trainMode === 'dot' ? 'visible' : 'none')
  }, [ready, trainsVisible, trainMode])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || !mapTicket || screen !== 'routes') return
    const ticket = mapTicket
    const {asset} = ticket
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 10000)
    let disposed = false
    const cancel = () => setMapTicket(null)
    map.on('dragstart', cancel)
    const focus = (coordinates: Coordinates) => {
      interaction.current.resumeAt = performance.now() + 1800
      map.easeTo({center:coordinates, zoom:Math.max(16, map.getZoom()), pitch:Math.min(55,map.getPitch()), duration:850})
    }
    const open = async () => {
      if (asset.kind === 'train' && !ticket.sample) {
        const live = liveTrainRef.current(asset.identifier)
        if (live) return selectTrainRef.current(live, false)
      }
      // Old basemap requests only stored the feature ID. Try the loaded tiles.
      if (!asset.target && asset.kind === 'track' && asset.identifier.startsWith('MAP-')) {
        const feature = map.queryRenderedFeatures({layers:RAIL_LAYERS.filter(id=>map.getLayer(id))})
          .find(item => railId(item) === asset.identifier)
        const geometry = feature?.geometry
        if (feature && (geometry?.type === 'LineString' || geometry?.type === 'MultiLineString')) {
          const line = geometry.type === 'LineString' ? geometry.coordinates : geometry.coordinates[0]
          const coordinates = line?.[Math.floor(line.length/2)]
          if (validPosition(coordinates)) {
            focus(coordinates)
            selectRailRef.current({identifier:asset.identifier, name:asset.title, kind:propertyOf(feature,'class') ?? '', coordinates, geometry})
            return
          }
        }
      }
      const target = await locateTicket(ticket, controller.signal)
      if (disposed) return
      if (target?.type === 'train' && validPosition(target.fix.location.coordinates)) {
        const live = liveTrainRef.current(asset.identifier)
        selectTrainRef.current(live ?? target.fix, !live)
      } else if (target?.type === 'rail' && validPosition(target.rail.coordinates)) {
        focus(target.rail.coordinates)
        selectRailRef.current({...target.rail, identifier:asset.identifier, name:asset.title})
      } else if (target?.type === 'infra' && validPosition(target.coordinates)) {
        focus(target.coordinates)
        setSelectedInfra(infraLayersRef.current.get(target.entity.kind)?.entities.get(target.entity.key)?.() ?? target.entity)
        setSelectedInfraCoordinates(target.coordinates)
      } else if (target?.type === 'demo-train') {
        focus(target.coordinates)
        setDemoTrain(target)
      } else setLocationFailed(true)
    }
    void open().catch(() => { if (!disposed) setLocationFailed(true) })
      .finally(() => { if (!disposed) setMapTicket(null) })
    return () => {
      disposed = true
      window.clearTimeout(timeout)
      controller.abort()
      map.off('dragstart', cancel)
    }
  }, [ready, mapTicket, screen])

  // Demo assets and archived trains are absent from the live map sources.
  useEffect(() => {
    const map = mapRef.current
    const demoInfra = selectedInfra?.identifier.startsWith('DEMO-') ? selectedInfra : null
    const coordinates = demoInfra ? selectedInfraCoordinates : demoTrain?.coordinates ??
      (selectedTrain?.archived ? selectedTrain.location.coordinates : null)
    if (!map || !coordinates) return
    const element = document.createElement('div')
    element.className = 'request-position'
    if (demoInfra) {
      const icon = document.createElement('img')
      icon.src = infraIconDataUri(demoInfra.kind, demoInfra.color)
      icon.alt = demoInfra.title
      element.style.borderColor = demoInfra.color
      element.append(icon)
    }
    const marker = new maplibregl.Marker({element, subpixelPositioning:true}).setLngLat(coordinates).addTo(map)
    return () => { marker.remove() }
  }, [selectedInfra,selectedInfraCoordinates,demoTrain,selectedTrain?.archived,selectedTrain?.location])

  const navigateToPlace = (place: SearchResult) => {
    const map = mapRef.current
    if (!map) return
    setMapTicket(null)
    setLocationFailed(false)
    clearRailRef.current()
    setSelectedTrain(null)
    if ('entity' in place) {
      interaction.current.resumeAt = performance.now() + 1800
      map.easeTo({center: place.coordinates, zoom: Math.max(16, map.getZoom()), pitch: Math.min(55, map.getPitch()), duration: 850})
      setSelectedInfra(place.entity)
      setSelectedInfraCoordinates(place.coordinates)
      return
    }
    if (place.bbox) map.fitBounds([[place.bbox[0], place.bbox[1]], [place.bbox[2], place.bbox[3]]], { padding: { top: 100, bottom: 60, left: 40, right: 40 }, maxZoom: 15, pitch: 48, bearing: 0, duration: 1200 })
    else map.flyTo({ center: place.center, zoom: 14, pitch: 48, bearing: 0, duration: 1200, essential: true })
  }

  const setLayerGroup = (group: LayerGroup, visible: boolean) => {
    if (!visible) {
      if (group.id === 'finland-trains') { setSelectedTrain(null); setDemoTrain(null) }
      if ((group.id === 'rail' && selectedRail) || (group.id === 'infra-assets' && selectedInfra)) clearRailRef.current()
    }
    setLayers((previous) => ({ ...previous, [group.id]: visible }))
  }

  const flyToInitialView = () => { setMapTicket(null); clearRailRef.current(); setSelectedTrain(null); mapRef.current?.flyTo({ ...INITIAL_CAMERA, duration: 900, essential: true }) }
  const flyToTrackView = () => mapRef.current?.flyTo({ center: INITIAL_CAMERA.center, zoom: 14.1, pitch: 68, bearing: -30, duration: 900, essential: true })
  const zoomBy = (delta: number) => mapRef.current?.zoomTo(mapRef.current.getZoom() + delta, { duration: 260 })
  const rotateNorth = () => mapRef.current?.rotateTo(0, { duration: 300 })
  const copy = translations[language]
  const logo = language==='ru' ? '/reliq-logo-ru.svg' : '/reliq-logo.svg'
  function showBoard(id?: number) {
    location.hash='requests'
    setFocusId(id)
    setScreen('tasks')
    setPanelOpen(false)
  }
  function requestAction(asset: Asset) {
    const pending=tickets.find(t=>t.stage!=='done' && sameAsset(t.asset,asset))
    return <RequestAction language={language} status={currentCondition(tickets,asset)} pending={pending?.stage}
      open={()=>{ setCreatedId(undefined); pending ? showBoard(pending.id) : setRequestAsset(asset) }}/>
  }
  function submitRequest(fields: Pick<Ticket,'next'|'comment'|'author'>) {
    if (!requestAsset) return
    const id=tickets.reduce((n,t)=>Math.max(t.id,n),0)+1
    setTickets([{id,asset:requestAsset,current:currentCondition(tickets,requestAsset),stage:'new',history:[{stage:'new', at:Date.now()}],...fields},...tickets])
    setRequestAsset(null)
    if (selectedInfra && sameAsset(selectedInfra,requestAsset)) {
      clearRailRef.current()
      setCreatedId(id)
    } else showBoard(id)
  }
  const selectedTrainRoute = selectedTrain ? getRouteStops(selectedTrain.details, stationDirectory.names[language], language) : null
  const selectedTrainLabel = selectedTrain?.details?.commuterLineID || selectedTrain?.details?.trainType || copy.train
  const selectedTrainDelay = selectedTrainRoute?.stops.find((stop) => (stop.liveEstimateTime ?? stop.estimatedTime) && stop.differenceInMinutes !== undefined)?.differenceInMinutes

  const firstStop = selectedTrainRoute?.stops[0]
  const lastStop = selectedTrainRoute?.stops.at(-1)
  const routeStart = Date.parse(firstStop?.actualTime ?? firstStop?.scheduledTime ?? '')
  const routeEnd = Date.parse(lastStop?.liveEstimateTime ?? lastStop?.estimatedTime ?? lastStop?.scheduledTime ?? '')
  const routeProgress = routeEnd > routeStart ? Math.min(1, Math.max(0, (now - routeStart) / (routeEnd - routeStart))) : 0
  const routeProgressPercent = routeProgress * 100
  const routeMarkerPosition = `clamp(24px, ${routeProgressPercent}%, calc(100% - 24px))`
  const layerText: Record<string, { label: string; description: string }> = {
    'finland-trains': { label: copy.trainTraffic, description: copy.trainTrafficDescription },
    'infra-assets': { label: copy.railInfrastructure, description: copy.railInfrastructureDescription },
    rail: { label: copy.railways, description: copy.railwaysDescription },
    buildings: { label: copy.buildings, description: copy.buildingsDescription },
    roads: { label: copy.roadNetwork, description: copy.roadNetworkDescription },
    labels: { label: copy.labels, description: copy.labelsDescription },
  }
  const localizedTrainFeedStatus = trainFeedStatus.startsWith('Updated ')
    ? `${copy.updated} ${trainFeedStatus.slice(8)}`
    : trainFeedStatus === 'Digitraffic unavailable' ? copy.digitrafficUnavailable : copy.loadingTelemetry
  const infraProgress = infraStatus.state === 'loading' ? `${infraStatus.completed}/${INFRA_ENTITIES.length}` : null
  const localizedInfraFeedStatus = (() => {
    switch (infraStatus.state) {
      case 'hidden': return copy.layerHidden
      case 'zoom': return copy.zoomInfra
      case 'error': return copy.infraUnavailable
      case 'timeout': return copy.infraTimeout
      case 'loading': return `${copy.loadingInfrastructure} · ${infraProgress}`
      case 'ready': {
        const { completed, objects } = infraStatus
        const partial = completed < INFRA_ENTITIES.length ? ` · ${completed}/${INFRA_ENTITIES.length} ${copy.feeds}` : ''
        return `${objects.toLocaleString(language)} ${copy.objectsInView}${partial}`
      }
    }
  })()
  const localizedRouteStatus = routeStatus === 'Loading route...'
    ? copy.loadingRoute
    : routeStatus === 'Planned rail route / Infra API' ? copy.plannedRoute
      : routeStatus === 'Route geometry unavailable' ? copy.routeUnavailable : routeStatus

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-slate-100 text-slate-900" data-request-open={!!requestAsset}>
      <div ref={mapContainer} className="absolute inset-0 map-surface" aria-label={copy.interactiveMap} />

      <header className="app-header">
        <div className="brand"><img src={isMobile ? '/reliq-mark.svg' : logo} alt={language==='ru'?'Релик':'Reliq'} /></div>
        <nav className="view-tabs" aria-label={copy.workspace}>
          <Button variant="ghost" aria-pressed={screen === 'routes'} onClick={() => {setScreen('routes');location.hash='routes'}}><Route size={20} /> {copy.routes}</Button>
          <Button variant="ghost" aria-pressed={screen === 'tasks'} onClick={() => showBoard()}><Tabs size={20} weight="fill" /> {copy.tasks}</Button>
        </nav>
        {screen === 'routes' && <div className="map-toolbar">
          <PlaceSearch onSelect={navigateToPlace} language={language} infraLayers={searchLayers} stations={stationDirectory} mobile={isMobile} />
          <Button variant="outline" size="icon" onClick={flyToInitialView} aria-label={copy.centerMap} title={copy.centerMap}><LocateFixed size={20} /></Button>
          <Button ref={layersButton} variant={panelOpen ? 'default' : 'outline'} size="icon" aria-label={copy.layers} title={copy.layers} aria-expanded={panelOpen} aria-controls="scene-panel" onClick={() => setPanelOpen(!panelOpen)}><Layers size={20} /></Button>
        </div>}
      </header>
      {screen === 'tasks' && <RequestBoard language={language} tickets={tickets} focusId={focusId} move={moveRequest} showOnMap={showOnMap}/>}
      {requestAsset && <RequestForm language={language} asset={requestAsset} status={currentCondition(tickets,requestAsset)} close={()=>setRequestAsset(null)} submit={submitRequest}/>}
      {createdId && !requestError && screen === 'routes' && <RequestNotice language={language}/>}
      {requestError && <p className="absolute bottom-4 right-4 z-50 rounded-lg bg-amber-100 p-3 text-xs" role="alert">{copy.settingsError}</p>}
      <div hidden={screen !== 'routes'}>
      {(locationFailed || mapTicket) && <div role="status" className="map-lookup">{locationFailed ? copy.locationMissing : copy.locating}</div>}
      {/* Mobile reserves this area for the search and map controls. */}
      {!isMobile && <div className="map-status-stack">
        {layers['infra-assets'] && <InfraLegend language={language} />}
        <CameraReadout map={ready ? mapRef.current : null} title={copy.mapCenter} />
      </div>}
      {panelOpen && <aside ref={panel} id="scene-panel" aria-labelledby="scene-heading" className="scene-panel absolute right-4 top-[68px] z-50 flex w-[min(332px,calc(100vw-32px))] flex-col rounded-2xl border border-white/80 bg-white/95  backdrop-blur-md">
        <div className="flex items-start justify-between border-b border-slate-100 px-4 py-4">
          <div>
            <p id="scene-heading" className="text-sm font-normal tracking-[-0.02em]">{copy.layersScene}</p>
            <p className="mt-0.5 text-xs text-slate-500">{copy.mapSettings}</p>
          </div>
          <Button variant="ghost" size="icon" className="-mr-2 h-8 w-8" onClick={() => { setPanelOpen(false); layersButton.current?.focus() }} aria-label={copy.closeLayers}>
            <X size={16} />
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <section aria-labelledby="layers-title">
            <h1 id="layers-title" className="mb-2 text-[10px] font-normal uppercase tracking-[0.12em] text-slate-400">{copy.display}</h1>
            <div className="overflow-hidden rounded-xl border border-slate-100">
              {LAYER_GROUPS.map((group, index) => {
                const Icon = group.icon
                const text = layerText[group.id]
                return (
                  <label key={group.id} className={`flex cursor-pointer items-center gap-3 px-3 py-3 hover:bg-slate-50 ${index ? 'border-t border-slate-100' : ''}`}>
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-slate-600"><Icon size={15} aria-hidden="true" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-normal text-slate-700">{text.label}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-slate-400">{group.id === 'finland-trains' ? localizedTrainFeedStatus : group.id === 'infra-assets' ? localizedInfraFeedStatus : text.description}</span>
                    </span>
                    <Switch disabled={!ready} checked={layers[group.id]} onCheckedChange={(visible) => setLayerGroup(group, visible)} aria-label={`${copy.showLayer}: ${text.label}`} />
                  </label>
                )
              })}
            </div>
            {isMobile && layers['infra-assets'] && <InfraLegend language={language} />}
            <fieldset className="mt-3" disabled={!layers['infra-assets']}>
              <legend className="mb-1.5 text-xs text-slate-500">{copy.infrastructureDisplay}</legend>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
                {(['point', 'icon'] as const).map((mode) => (
                  <label key={mode} className="relative">
                    <input type="radio" name="infra-mode" value={mode} checked={mode === infraMode} onChange={() => setInfraMode(mode)} className="peer sr-only" />
                    <span className="block cursor-pointer rounded-md py-1.5 text-center text-xs text-muted-foreground peer-checked:bg-white peer-checked:text-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:opacity-50">
                      {mode === 'point' ? copy.points : copy.icons}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="mt-3" disabled={!trainsVisible}>
              <legend className="mb-1.5 text-xs text-slate-500">{copy.trainDisplay}</legend>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
                {(['dot', 'locomotive'] as const).map((mode) => (
                  <label key={mode} className="relative">
                    <input type="radio" name="train-mode" value={mode} checked={mode === trainMode} onChange={() => setTrainMode(mode)} className="peer sr-only" />
                    <span className="block cursor-pointer rounded-md py-1.5 text-center text-xs text-muted-foreground peer-checked:bg-white peer-checked:font-normal peer-checked:text-foreground  peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:opacity-50">
                      {mode === 'dot' ? copy.dot : copy.locomotive}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="mt-3">
              <legend className="mb-1.5 text-xs text-slate-500">{copy.language}</legend>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
                {(['ru', 'en'] as const).map((value) => (
                  <label key={value} className="relative">
                    <input type="radio" name="interface-language" value={value} checked={value === language} onChange={() => setLanguage(value)} className="peer sr-only" />
                    <span className="block cursor-pointer rounded-md py-1.5 text-center text-xs text-muted-foreground peer-checked:bg-white peer-checked:text-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
                      {value === 'ru' ? copy.russian : copy.english}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </section>

          <section className="mt-5" aria-labelledby="terrain-title">
            <h2 id="terrain-title" className="mb-2 text-[10px] font-normal uppercase tracking-[0.12em] text-slate-400">{copy.scene3d}</h2>
            <div className="rounded-xl border border-slate-100 p-3">
              <div className="flex items-center gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-slate-900 text-white"><Mountain size={15} aria-hidden="true" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-normal text-slate-700">{copy.terrain}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">{copy.terrainDescription}</p>
                </div>
                <Switch checked={terrainEnabled} onCheckedChange={setTerrainEnabled} aria-label={copy.enableTerrain} />
              </div>
              <label className="mt-3 flex cursor-pointer items-center gap-3 border-t border-slate-100 pt-3">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-slate-600"><RotateCw size={15} aria-hidden="true" /></span>
                <span className="flex-1 text-sm font-normal text-slate-700">{copy.autoRotate}</span>
                <Switch checked={autoRotate} onCheckedChange={setAutoRotate} aria-label={copy.autoRotate} />
              </label>
              <label className="mt-3 flex cursor-pointer items-center gap-3 border-t border-slate-100 pt-3">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-slate-600"><LocateFixed size={15} aria-hidden="true" /></span>
                <span className="flex-1 text-sm text-slate-700">{copy.followTrain}</span>
                <Switch checked={followTrain} onCheckedChange={setFollowTrain} aria-label={copy.followTrain} />
              </label>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button variant="outline" size="sm" onClick={flyToTrackView}><Compass size={14} /> {copy.trackView}</Button>
                <Button variant="outline" size="sm" onClick={rotateNorth}><RotateCcw size={14} /> {copy.north}</Button>
              </div>
            </div>
          </section>

          <section className="mt-5" aria-labelledby="tips-title">
            <h2 id="tips-title" className="mb-2 text-[10px] font-normal uppercase tracking-[0.12em] text-slate-400">{copy.navigation}</h2>
            <div className="flex gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-[11px] leading-4 text-slate-500">
              <MousePointer2 className="mt-0.5 shrink-0 text-slate-400" size={14} aria-hidden="true" />
              <p>{copy.navigationHelp}</p>
            </div>
          </section>
        </div>

        <div className="border-t border-slate-100 px-4 py-3 text-[10px] text-slate-400">
          {settingsError && <p role="status">{copy.settingsError}</p>}
          {copy.attribution}
        </div>
      </aside>}

      {!isMobile && <div className="absolute bottom-4 right-4 z-10 flex flex-col overflow-hidden rounded-xl border border-white/80 bg-white/95  backdrop-blur-md">
        <Button variant="ghost" size="icon" className="rounded-none border-b border-slate-100" onClick={() => zoomBy(1)} aria-label={copy.zoomIn}><Plus size={17} /></Button>
        <Button variant="ghost" size="icon" className="rounded-none" onClick={() => zoomBy(-1)} aria-label={copy.zoomOut}><Minus size={17} /></Button>
      </div>}

      {selectedRail && mapRef.current && (
        <MapAnchor kind="rail" map={mapRef.current} coordinates={selectedRail.coordinates}>
          <div className="absolute bottom-3 left-1/2 h-24 w-px -translate-x-1/2 bg-slate-800/65" aria-hidden="true" />
          <div className="absolute bottom-0 left-1/2 grid h-5 w-5 -translate-x-1/2 translate-y-1/2 place-items-center rounded-full border-2 border-slate-800 bg-white " aria-hidden="true">
            <span className="h-2 w-2 rounded-full bg-[#53FFEB]" />
          </div>
          <Card role="region" aria-label={copy.trackInspector} className="rail-popover pointer-events-auto absolute left-1/2 w-[min(360px,calc(100vw-32px))] -translate-x-1/2 rounded-lg border border-white/80 bg-card/95 backdrop-blur-md">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-slate-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-md bg-slate-100 text-slate-700"><Route size={14} aria-hidden="true" /></span>
                <p className="text-sm font-normal">{copy.trackInspector}</p>
              </div>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => clearRailRef.current()} aria-label={copy.closeTrackInspector}><X size={17} /></Button>
            </CardHeader>
            <CardContent className="p-4 pt-4">
              <p className="text-[10px] font-normal uppercase tracking-[0.12em] text-slate-400">{copy.selectedFeature}</p>
              <p className="mt-1 truncate text-[15px] font-normal tracking-[-0.02em] text-slate-800">{selectedRail.name==='Unnamed section'?selectedRail.identifier:selectedRail.name}</p>
              <p className="mt-0.5 text-xs text-slate-500">{formatRailKind(selectedRail.kind, language)}</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-slate-50 p-2.5"><p className="text-[10px] uppercase tracking-[0.08em] text-slate-400">{copy.status}</p><p className="mt-1 text-xs font-normal text-slate-700">{copy.mapGeometry}</p></div>
                <div className="rounded-lg bg-slate-50 p-2.5"><p className="text-[10px] uppercase tracking-[0.08em] text-slate-400">{copy.telemetry}</p><p className="mt-1 text-xs font-normal text-slate-400">{copy.notConnected}</p></div>
              </div>
            </CardContent>
            {requestAction({kind:'track',identifier:selectedRail.identifier,title:selectedRail.name==='Unnamed section'?selectedRail.identifier:selectedRail.name,
              target:{type:'rail',rail:selectedRail}})}
          </Card>
        </MapAnchor>
      )}

      {selectedInfra && !requestAsset && mapRef.current && selectedInfraCoordinates && (
        <InfraInspector
          key={selectedInfra.key}
          entity={selectedInfra}
          iconMode={infraMode === 'icon'}
          history={<RequestHistory language={language} tickets={assetTickets} />}
          map={mapRef.current}
          coordinates={selectedInfraCoordinates}
          onClose={() => clearRailRef.current()}
          language={language}
        >{requestAction({kind:selectedInfra.kind,identifier:selectedInfra.identifier,title:selectedInfra.title,
          target:{type:'infra',entity:selectedInfra,coordinates:selectedInfraCoordinates}})}</InfraInspector>
      )}

      {demoTrain && (
        <aside className="train-card" aria-label={demoTrain.asset.title}>
          <div className="train-card-header">
            <span className="train-icon"><TrainFront size={22} /></span>
            <div className="train-identity">{demoTrain.asset.title}<small>{copy.demoLocation}</small></div>
            <Button variant="ghost" size="icon" onClick={()=>setDemoTrain(null)} aria-label={copy.closeTrainCard}><X size={20}/></Button>
          </div>
          <dl className="train-facts">
            <div><TrainFront size={20}/><dt>{copy.identifier}</dt><dd>{demoTrain.asset.identifier}</dd></div>
            <div><MapPin size={20}/><dt>{copy.position}</dt><dd>{formatCoordinates(demoTrain.coordinates)}</dd></div>
          </dl>
          <RequestHistory language={language} tickets={tickets.filter(t=>sameAsset(t.asset,demoTrain.asset))}/>
          {requestAction(demoTrain.asset)}
        </aside>
      )}
      {selectedTrain && selectedTrainRoute && (
        <aside className="train-card" aria-label={`${copy.train} ${selectedTrain.trainNumber}`}>
          <div className="train-card-header">
            <span className="train-icon"><TrainFront size={22} /></span>
            <div className="train-identity">{selectedTrainLabel} · {selectedTrain.trainNumber}<small>{selectedTrain.archived ? copy.lastPosition : 'Fintraffic / Digitraffic'}</small></div>
            <Button asChild variant="ghost" size="icon"><a href={`${DIGITRAFFIC_API}/trains/${selectedTrain.departureDate}/${selectedTrain.trainNumber}`} target="_blank" rel="noreferrer" aria-label={copy.openTrainData}><ArrowUpRight size={20} /></a></Button>
            <Button variant="ghost" size="icon" onClick={() => setSelectedTrain(null)} aria-label={copy.closeTrainCard}><X size={20} /></Button>
          </div>
          <div className="train-card-body">
            <h2 className="train-route"><span>{selectedTrainRoute.origin}</span><span className="destination"><span aria-hidden="true">→</span>{selectedTrainRoute.destination}</span></h2>
            <div className="train-hero">
              <div><div className="train-speed">{selectedTrain.speed}<span>{copy.speedUnit}</span></div>
                <Badge className={`train-status ${selectedTrain.archived || now - Date.parse(selectedTrain.timestamp) > 120000 ? 'stale' : selectedTrain.speed > 0 ? 'moving' : 'stopped'}`}>
                  {selectedTrain.archived || now - Date.parse(selectedTrain.timestamp) > 120000 ? copy.signalLost : selectedTrain.speed > 0 ? copy.inTransit : copy.stopped}
                </Badge>
              </div>
              <img src="/train-img.svg" alt="" />
            </div>
            <div className="route-times"><div>{selectedTrainRoute.origin}<small>{selectedTrainRoute.originTime}</small></div><div>{selectedTrainRoute.destination}<small>{selectedTrainRoute.destinationTime}</small></div></div>
            <div className="route-progress" role="progressbar" aria-label={copy.scheduledProgress} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(routeProgress * 100)} title={copy.scheduledProgressTitle}>
              <span className="route-progress-complete" style={{ width: routeProgress <= 0 ? 0 : `calc(${routeMarkerPosition} - 16px)` }} />
              <img className="route-progress-train" src="/train-traction.svg" alt="" style={{ left: routeMarkerPosition }} />
              <span className="route-progress-remaining" style={{ left: routeProgress >= 1 ? '100%' : `calc(${routeMarkerPosition} + 16px)` }} />
            </div>
          </div>
          {routeStatus && <p className="sr-only" role="status">{localizedRouteStatus}</p>}
          <dl className="train-facts">
            <div><TrainFront size={20} /><dt>{copy.serviceStatus}</dt><dd>{selectedTrain.loadingDetails ? copy.loading : selectedTrain.detailsError ? copy.unavailable : selectedTrainDelay ? `${selectedTrainDelay > 0 ? '+' : ''}${selectedTrainDelay} ${copy.minuteShort}` : copy.onSchedule}</dd></div>
            <div><MapPin size={20} /><dt>{copy.position}</dt><dd>{formatCoordinates(selectedTrain.location.coordinates)}</dd></div>
            <div><Clock3 size={20} /><dt>{copy.lastUpdated}</dt><dd>{formatTime(selectedTrain.timestamp)}</dd></div>
          </dl>
          {requestAction({kind:'train',title:selectedTrainLabel+' '+selectedTrain.trainNumber,identifier:selectedTrain.departureDate+' / '+selectedTrain.trainNumber,
            target:{type:'train',fix:trainFix(selectedTrain)}})}
        </aside>
      )}

      {mapError && (
        <div className="map-error absolute bottom-4 left-4 z-20 max-w-sm rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 ">
          {copy.mapLoadError} {mapError}
        </div>
      )}
      {layers['infra-assets'] && infraStatus.state === 'loading' ? (
        <div className="infra-loading" role="status" aria-atomic="true">
          <Layers size={15} aria-hidden="true" />
          {copy.loadingInfrastructure}
          <span>{infraProgress}</span>
          <i aria-hidden="true" style={{ transform: `scaleX(${infraStatus.completed / INFRA_ENTITIES.length})` }} />
        </div>
      ) : (
        !isMobile && <div className="pointer-events-none absolute bottom-5 left-1/2 z-[2] hidden -translate-x-1/2 items-center gap-2 text-[10px] font-normal text-slate-500 sm:flex">
          <Expand size={12} /> {copy.scrollHelp}
        </div>
      )}
      </div>
      {screen==='routes' && !loadingDismissed && !(ready && feedSettled) && <div className="preloader" role="status" aria-live="polite">
        <img src={logo} alt={language==='ru'?'Релик':'Reliq'} />
        <div className="loading-label">{ready ? <TrainFront size={22} /> : <Mountain size={22} />}{ready ? copy.loadingTrains : copy.loadingMap}</div>
        <div className="loading-track"><span /></div>
        {(loadingSlow || mapError) && <Button variant="ghost" onClick={() => setLoadingDismissed(true)}>{copy.continueToMap}</Button>}
      </div>}
    </main>
  )
}
