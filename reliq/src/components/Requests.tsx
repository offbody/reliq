import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ClipboardText, HardHat, MagnifyingGlass, Plus, Train, Wrench, X, CaretDown, Check, ClockCounterClockwise, CheckCircle, MapPin } from '@phosphor-icons/react'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Badge } from './ui/badge'
import { translations, type Language } from '@/lib/i18n'
import { INFRA_ENTITIES } from '@/lib/infra-api'
import { infraIconDataUri } from '@/lib/infra-icons'
import { useBoardDrag } from './useBoardDrag'
import { authors, conditions, stages, sampleComment, ticketHistory, type Author, type Asset, type Condition, type Stage, type Ticket } from '@/lib/requests'
import './requests.css'

const wording = {
  ru: {
    good:'Без замечаний', warning:'Аварийный', broken:'Поломка',
    worker:'Работник путей', inspector:'Инспектор', engineer:'Инженер',
    new:'Новые', active:'В работе', review:'На проверке', done:'Завершены',
    create:'Создать заявку', current:'Текущий статус', next:'Новый статус', comment:'Комментарий',
    hint:'Что произошло и где?', who:'Кто подаёт заявку', cancel:'Отмена', all:'Все объекты', trains:'Поезда',
    change:'Этап заявки', empty:'Нет заявок', pending:'Открыть заявку',
    history:'История изменений', created:'Заявка создана', close:'Закрыть', map:'Показать на карте',
    event:{ new:'Новая заявка', active:'В работе', review:'На проверке', done:'Завершена' },
    demo:'Демонстрационные данные', notice:'Статус изменится после завершения заявки.',
  },
  en: {
    good:'No issues', warning:'Emergency', broken:'Breakdown',
    worker:'Track worker', inspector:'Inspector', engineer:'Engineer',
    new:'New', active:'In progress', review:'In review', done:'Completed',
    create:'Create request', current:'Current status', next:'New status', comment:'Comment',
    hint:'What happened and where?', who:'Reported by', cancel:'Cancel', all:'All objects', trains:'Trains',
    change:'Request stage', empty:'No requests', pending:'Open request',
    history:'Change history', created:'Request created', close:'Close', map:'Show on map',
    event:{ new:'New request', active:'In progress', review:'In review', done:'Completed' },
    demo:'Demo data', notice:'The status changes when the request is completed.',
  }
}
type Local = {language: Language}
const icons = {worker:HardHat, inspector:ClipboardText, engineer:Wrench}
function Chip({value,language}: Local & {value: Condition}) {
  return <Badge variant="outline" className={'condition '+value}>{wording[language][value]}</Badge>
}
function AssetName({asset,language}: Local & {asset: Asset}) {
  const d=INFRA_ENTITIES.find(item=>item.kind===asset.kind)
  const copy=translations[language]
  return <div className="asset-name">
    {d ? <img src={infraIconDataUri(d.kind,d.color)} alt=""/> : <span><Train size={22}/></span>}
    <div><h3>{asset.title} · {d ? copy.infraKindSingle[d.kind] : copy.train}</h3>
      <small>{copy.identifier} · {asset.identifier}</small>
    </div>
  </div>
}

export function RequestNotice({language}: Local) {
  return <div role="status" className="request-notice">
    <CheckCircle size={23} color="#239a60" />{wording[language].created}
  </div>
}

export function RequestHistory({language,tickets,compact=false}:Local & {tickets:Ticket[]; compact?:boolean}) {
  const [expanded,setExpanded] = useState(false)
  const w = wording[language]
  if (!tickets.length) return null
  return <div className="request-history">
    <button type="button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      <ClockCounterClockwise size={16}/>{w.history}<CaretDown size={14}/>
    </button>
    {expanded && tickets.map(ticket => <section key={ticket.id}>
      {!compact && <>
        <div className="history-title">№ {ticket.id} · {w[ticket.author]}</div>
        <div className="change-row"><Chip value={ticket.current} language={language}/><ArrowRight size={14}/><Chip value={ticket.next} language={language}/></div>
        {ticket.comment && <p>{sampleComment(ticket, language === 'en')}</p>}
      </>}
      <ol>{ticketHistory(ticket).slice().reverse().map(({stage, at}, index) =>
        <li key={index} data-step={stage}>
          {w.event[stage]}
          {at !== undefined && <time dateTime={new Date(at).toISOString()}>
            {new Date(at).toLocaleString(language === 'ru' ? 'ru-RU' : 'en-GB', {dateStyle:'short',timeStyle:'short'})}
          </time>}
        </li>)}</ol>
    </section>)}
  </div>
}

export function RequestAction({language,status,open,pending}:Local & {status:Condition;open:()=>void;pending?:Stage}) {
  const w=wording[language]
  return <div className="request-action">
    <div className="flex flex-wrap gap-1">
      {pending === 'review' && <Badge className="condition in-review">{w.review}</Badge>}
      {(pending !== 'review' || status !== 'good') && <Chip value={status} language={language}/>}
    </div>
    <Button variant="outline" onClick={open}>{pending?<ClipboardText size={17}/>:<Plus size={17}/>}{pending?w.pending:w.create}</Button>
  </div>
}

export function RequestForm({asset,language,status,close,submit}:Local & {
  asset:Asset;status:Condition;close:()=>void;submit:(value:Pick<Ticket,'next'|'comment'|'author'>)=>void
}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const w=wording[language]
  const [next,setNext]=useState<Condition|null>(null)
  const [author,setAuthor]=useState<Author|null>(null)
  const [comment,setComment]=useState('')
  useEffect(()=>{
    const node=dialog.current!
    node.showModal()
    return ()=>node.close()
  },[])
  return <dialog ref={dialog} className="request-dialog" aria-labelledby="request-title"
    onCancel={close} onClick={e=>{if(e.target===dialog.current)close()}}>
    <form onSubmit={e=>{e.preventDefault();if(next && author)submit({next,author,comment:comment.trim()})}}>
      <header><h2 id="request-title">{w.create}</h2><Button type="button" size="icon" variant="ghost" aria-label={w.close} onClick={close}><X size={19}/></Button></header>
      <div className="request-fields">
        <AssetName asset={asset} language={language}/>
        <div className="current-state">{w.current}<Chip value={status} language={language}/></div>
        <fieldset><legend>{w.next}</legend><div className="option-row">
          {conditions.map(c=><label key={c}>
            <input className="sr-only" type="radio" name="status" value={c} disabled={c===status} checked={c===next} onChange={()=>setNext(c)}/>
            <span className={'condition '+c}>{w[c]}</span></label>)}
        </div></fieldset>
        <label>{w.comment}<textarea placeholder={w.hint} rows={3} maxLength={700} value={comment} onChange={e=>setComment(e.target.value)}/></label>
        <fieldset><legend>{w.who}</legend><div className="option-row roles">
          {authors.map(role=>{const Icon=icons[role];return <label key={role}>
            <input type="radio" className="sr-only" name="role" value={role} checked={role===author} onChange={()=>setAuthor(role)}/>
            <span><Icon size={20}/>{w[role]}</span></label>})}
        </div></fieldset>
        <p>{w.notice}</p>
      </div>
      <footer><Button type="button" variant="outline" onClick={close}>{w.cancel}</Button>
        <Button type="submit" disabled={!next || !author}><Plus size={17}/>{w.create}</Button></footer>
    </form>
  </dialog>
}

const categories=['train','track-circuit','track','platform','switch','signal','balise','bridge','tunnel','axle-counter'] as const
export function Board({language,tickets,move,focusId,showOnMap}:Local & {
  tickets:Ticket[];move:(id:number,to:Stage)=>void;focusId?:number;showOnMap:(ticket:Ticket)=>void
}) {
  const [filter,setFilter]=useState<Asset['kind']|'all'>('all')
  const {preview,moving,hover,handlers}=useBoardDrag(move)
  const w=wording[language]
  const copy=translations[language]
  const matches=tickets.filter(t=>filter==='all'||t.asset.kind===filter)
  useEffect(()=>{if(focusId)document.getElementById('issue-'+focusId)?.scrollIntoView({block:'nearest',inline:'nearest'})},[focusId])
  return <section className="request-board" aria-label={copy.tasks}>
    <div className="board-heading"><h1>{copy.tasks} <span>{matches.length}</span></h1><small>{w.demo}</small></div>
    <div className="category-row" role="group" aria-label={w.all}>
      {(['all',...categories] as const).map(kind=><Button variant="ghost" size="sm" key={kind} aria-pressed={filter===kind} onClick={()=>setFilter(kind)}>
        {kind==='all'?w.all:kind==='train'?w.trains:copy.infraKinds[kind]}
      </Button>)}
    </div>
    <div className="board-columns" {...handlers} onDragStart={e=>e.preventDefault()}>
      {stages.map(stage=>{
        const column=matches.filter(t=>t.stage===stage)
        return <section key={stage} className={'board-column '+stage} data-stage={stage} data-active={hover===stage}>
          <h2>{w[stage]}<small>{column.length}</small></h2>
          <div className="column-body">
            {!column.length && <div className="empty-column"><MagnifyingGlass size={20}/>{w.empty}</div>}
            {column.map(t=>{
              const Icon=icons[t.author]
              return <Card id={'issue-'+t.id} key={t.id} data-focused={focusId===t.id} className="issue"
                data-ticket={stage==='done'?undefined:t.id} data-moving={moving===t.id}>
                <header><div className="issue-byline"><span>№ {t.id}</span><span><Icon size={15}/>{w[t.author]}</span></div>
                  {stage==='done'?<span><Check size={15}/>{w.done}</span>:
                    <label className="stage-select">{w[stage]}<CaretDown size={12}/><select aria-label={w.change+' № '+t.id} value={stage} onChange={e=>move(t.id,e.target.value as Stage)}>
                      {stages.map(s=><option key={s} value={s}>{w[s]}</option>)}
                    </select></label>}
                </header>
                <div className="issue-object">
                  <AssetName asset={t.asset} language={language}/>
                  <Button type="button" variant="ghost" size="icon" title={w.map} aria-label={w.map}
                    onClick={()=>showOnMap(t)}><MapPin size={19}/></Button>
                </div>
                <div className="change-row"><Chip value={t.current} language={language}/><ArrowRight size={14}/><Chip value={t.next} language={language}/></div>
                {t.comment && <p>{sampleComment(t,language==='en')}</p>}
                <RequestHistory language={language} tickets={[t]} compact/>
              </Card>
            })}
          </div>
        </section>
      })}
    </div>
    <div ref={preview} className="ticket-preview" aria-hidden="true" hidden={moving===undefined}>№ {moving}</div>
  </section>
}
