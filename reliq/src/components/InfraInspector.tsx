import { GitBranch, IdentificationCard, MapPin, X } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import type { InfraEntity } from '@/lib/infra-api'
import { infraIconDataUri } from '@/lib/infra-icons'
import { translations, type Language } from '@/lib/i18n'
import type { ReactNode } from 'react'
import type { Map } from 'maplibre-gl'
import { MapAnchor } from './MapAnchor'

type InfraInspectorProps = {
  entity: InfraEntity
  iconMode: boolean
  history: ReactNode
  map: Map
  coordinates: [number, number]
  onClose: () => void
  language: Language
  children: ReactNode
}

export function InfraInspector({ entity, iconMode, history, map, coordinates, onClose, language, children }: InfraInspectorProps) {
  const copy = translations[language]
  return (
    <MapAnchor map={map} coordinates={coordinates} kind="infra">
      {!iconMode && <>
        <div className="infra-stem absolute left-1/2 h-10 w-px -translate-x-1/2 bg-slate-700/55" aria-hidden="true" />
        <div className="absolute bottom-0 left-1/2 grid h-5 w-5 -translate-x-1/2 translate-y-1/2 place-items-center rounded-full border-2 border-slate-800 bg-white" aria-hidden="true">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entity.color }} />
        </div>
      </>}
      <Card role="region" aria-label={`${copy.infraKindSingle[entity.kind]} · ${copy.closeInspector}`} className="infra-inspector pointer-events-auto absolute left-1/2 w-[min(380px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-xl border border-slate-200/90 bg-card/95 backdrop-blur-md">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-slate-100 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <img className="h-10 w-10 shrink-0" src={infraIconDataUri(entity.kind, entity.color, 40)} alt="" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate text-sm font-normal text-slate-900">{entity.title}</p>
              <p className="mt-0.5 text-[11px] text-slate-400">{copy.infraKindSingle[entity.kind]} · {entity.identifier.startsWith('DEMO-') ? copy.demoLocation : 'Infra API'}</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="-mr-2 h-8 w-8 shrink-0" onClick={onClose} aria-label={copy.closeInspector}><X size={17} /></Button>
        </CardHeader>
        <CardContent className="infra-details max-h-[360px] overflow-y-auto p-0">
          {history}
          <dl className="divide-y divide-slate-100 px-4">
            <div className="grid grid-cols-[112px_1fr] gap-3 py-3 text-xs">
              <dt className="flex items-center gap-1.5 text-slate-400"><IdentificationCard size={14} />{copy.identifier}</dt>
              <dd className="break-all text-right text-slate-700">{entity.identifier}</dd>
            </div>
            {entity.details.map((detail) => (
              <div key={`${detail.label}-${detail.value}`} className="grid grid-cols-[112px_1fr] gap-3 py-2.5 text-xs">
                <dt className="text-slate-400">{copy.technicalLabels[detail.label as keyof typeof copy.technicalLabels] ?? detail.label}</dt>
                <dd className="break-words text-right text-slate-700">{detail.value}</dd>
              </div>
            ))}
            {entity.connections.length > 0 && (
              <div className="py-3 text-xs">
                <dt className="mb-2 flex items-center gap-1.5 text-slate-400"><GitBranch size={14} />{copy.trackConnections}</dt>
                <dd className="space-y-1.5">
                  {entity.connections.map((connection, index) => <div key={`${connection}-${index}`} className="rounded-lg bg-slate-50 px-2.5 py-2 text-slate-700">{connection}</div>)}
                </dd>
              </div>
            )}
            <div className="grid grid-cols-[112px_1fr] gap-3 py-3 text-xs">
              <dt className="flex items-center gap-1.5 text-slate-400"><MapPin size={14} />{copy.position}</dt>
              <dd className="text-right text-slate-700">{coordinates[1].toFixed(5)}° N, {coordinates[0].toFixed(5)}° E</dd>
            </div>
          </dl>
        </CardContent>
        {children}
      </Card>
    </MapAnchor>
  )
}
