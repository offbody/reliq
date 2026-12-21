import {labels} from './media/labels.js'
import {positions} from './media/markers.js'
import {route} from './media/route.js'

const keyframes = positions.map((row,i)=>row.concat(labels[i]))
const film = document.querySelector('.hero video')
const toggle = document.querySelector('#playback')
const tags = document.querySelectorAll('.tag')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let requested = !reduced.matches
let visible = false
let frame

// MapLibre projections sampled every ten frames. The second half retraces the first.
function project(time) {
  const end = positions.at(-1)[0]
  const at = Math.max(0, end - Math.abs(end - time * 25))
  const i = Math.min(Math.floor(at / 10), positions.length - 2)
  const a = keyframes[i], b = keyframes[i + 1]
  const t = (at - a[0]) / (b[0] - a[0])
  const mix = k => a[k] + t * (b[k] - a[k])
  tags.forEach((tag, j) => {
    tag.style.left = mix(1 + 2*j) / 16 + '%'
    tag.style.top = mix(2 + 2*j) / 9 + '%'
  })
}
function update() {
  project(film.currentTime)
  if (!film.paused) frame = requestAnimationFrame(update)
}
function state(playing) {
  toggle.setAttribute('aria-label', playing ? 'Приостановить видео' : 'Воспроизвести видео')
  toggle.querySelector('use').setAttribute('href', playing ? '#pause' : '#play')
  cancelAnimationFrame(frame)
  if (playing) update()
  demos.forEach(d=>d.sync())
}
function sync() {
  if (requested && visible && !document.hidden) film.play().catch(() => state(false))
  else film.pause()
}
film.addEventListener('play', () => state(true))
film.addEventListener('pause', () => state(false))
film.addEventListener('error', () => { toggle.hidden = true })
toggle.hidden = false
toggle.addEventListener('click', () => { requested = film.paused; sync(); demos.forEach(d=>d.sync()) })
reduced.addEventListener('change', () => { requested = !reduced.matches; sync(); demos.forEach(d=>d.sync()) })
document.addEventListener('visibilitychange', sync)
new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync() }).observe(film)


const demos = []
function demo(selector, seconds, draw) {
  const box=document.querySelector(selector+' figure')
  const video=box.querySelector('video')
  const timer=document.createElement('div')
  timer.className='timer'
  timer.setAttribute('aria-hidden','true')
  timer.append(document.createElement('span'))
  box.append(timer)
  const bar=timer.firstChild
  let elapsed=0, last, raf, shown=false
  function tick(now){
    if (video) elapsed=video.currentTime
    else if (last!=null) elapsed=(elapsed+Math.min(now-last,100)/1000)%seconds
    last=now
    const progress=elapsed/seconds
    bar.style.transform='scaleX('+progress+')'
    draw(progress,elapsed)
    raf=requestAnimationFrame(tick)
  }
  function sync(){
    cancelAnimationFrame(raf)
    last=null
    if(shown && requested && !document.hidden){
      if(video) video.play().catch(()=>{})
      raf=requestAnimationFrame(tick)
    }else video?.pause()
  }
  draw(0,0)
  new IntersectionObserver(([entry])=>{shown=entry.isIntersecting;sync()},{threshold:.1}).observe(box)
  document.addEventListener('visibilitychange',sync)
  demos.push({sync})
}
function ease(t){
  t=Math.min(1,Math.max(0,t))
  return t*t*(3-2*t)
}
const records=[
  ['IC 966',36,'17:34','19:40',125/126],
  ['IC 26',8,'11:00','19:39',1],
  ['P 8724',35,'19:38','20:41',1/63]
]
const ticket=document.querySelector('#ticket')
const speed=ticket.querySelector('#speed')
let current=-1
demo('#trains',12,(_,seconds)=>{
  const index=Math.floor(seconds/4)%3
  const [name,km,from,to,fraction]=records[index]
  if(current!==index){
    current=index
    ticket.querySelector('#number').textContent=name
    ticket.querySelector('#departure').textContent=from
    ticket.querySelector('#arrival').textContent=to
    ticket.style.setProperty('--progress',fraction)
    if(!reduced.matches)ticket.animate([{opacity:.4,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],{duration:420})
  }
  const value=String(Math.round(km*(reduced.matches?1:.75+.25*ease(seconds%4/.45))))
  if(speed.textContent!==value)speed.textContent=value
})

const view = document.querySelector('#route-map')
const scene = view.querySelector('svg')
const path = view.querySelector('#line')
path.setAttribute('d',route)
const length=path.getTotalLength()
const vehicle=view.querySelector('#vehicle')
const pulse=view.querySelector('.pulse')
const following=document.querySelector('.following .demo-label span')
let w,h,lastProgress=0
function drive(t){
  if(!w||!h)return
  lastProgress=t
  const mode=ease((t-.05)/.2)*ease((.97-t)/.22)
  const position=.15+.68*ease(t/.94)-.68*ease((t-.94)/.06)
  const p=path.getPointAtLength(length*position)
  const size=Math.max(w/1600,h/900)*(1+.63*mode)
  const cx=800+(p.x-800)*mode
  const cy=450+(p.y-450)*mode
  scene.style.transform='translate('+(w/2-cx*size)+'px,'+(h/2-cy*size)+'px) scale('+size+')'
  vehicle.setAttribute('transform','translate('+p.x+' '+p.y+') scale('+.48/size+')')
  pulse.style.strokeDashoffset=String(6-position*100)
  const label=mode>.5?'Слежение включено':'Весь участок'
  if(following.textContent!==label)following.textContent=label
}
new ResizeObserver(([entry])=>{w=entry.contentRect.width;h=entry.contentRect.height;drive(lastProgress)}).observe(view)
demo('#follow',14,drive)

const mini=document.querySelector('.mini-request')
const steps=['Создать заявку','Заявка № 319','В работе','На проверке','Завершена']
demo('#infra',12,(_,seconds)=>{
  const step=Math.floor(seconds/2.4)%steps.length
  if(mini.dataset.step===String(step))return
  mini.dataset.step=step
  const stage=mini.querySelector('.stage')
  stage.textContent=steps[step]
  if(!reduced.matches)stage.animate([{opacity:0,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],{duration:350})
})
const angle=document.querySelector('.camera-view span')
demo('#camera',8,(_,seconds)=>{
  const value=Math.round(Math.max(0,Math.min(60,(seconds-1)*20,(8-seconds)*20)))+'°'
  if(angle.textContent!==value)angle.textContent=value
})

