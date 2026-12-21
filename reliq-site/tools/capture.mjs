// Generate a UI-free film with the dashboard's MapLibre build, map style and train feed.
import {createServer} from 'node:http'
import {readFileSync, mkdirSync,writeFileSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {resolve} from 'node:path'
const out='.taste-skill/frames'
mkdirSync(out,{recursive:true})
const count=Number(process.argv[2]||0)
const infra=process.argv.includes('--infra')
const demo=process.argv.includes('--demos')
const config = { count, infra, demo, cameras: [
  [[24.9380,60.17555],15.46,61,-60],
  [[24.9380,60.17555],15.46,61,-82],
  [[24.933,60.199],16.2,54,-32],
  [[24.9414,60.172],16.5,62,-41],
]}
if(process.argv.includes('--labels'))config.labels=[[24.941717,60.175783],[24.938221,60.180782]]
if(demo){
  config.cameras=[
    [[24.933,60.1993],16.2,46,-71],
    ...Array.from({length:61},(_,i)=>[[24.9414,60.172],16.35,i,-40])
  ]
  config.route=JSON.parse(readFileSync('.taste-skill/raiteet.json')).features
    .find(f=>f.properties.tunnus==='PSL 442').geometry.coordinates[0]
}
if(infra) {
  config.cameras=Array(3).fill([[24.9338,60.1978],16.8,43,-55])
  config.layers=['raiteet','elementit','laiturit'].map(k=>JSON.parse(readFileSync('.taste-skill/'+k+'.json')))
}
const snapshot=out+'/positions.json'
if(process.argv.includes('--refresh')) {
  const r=await fetch('https://rata.digitraffic.fi/api/v1/train-locations/latest')
  if(!r.ok) throw Error(String(r.status))
  writeFileSync(snapshot,JSON.stringify((await r.json()).filter(t=>Math.abs(t.location.coordinates[0]-24.94)<.06 && Math.abs(t.location.coordinates[1]-60.19)<.05)))
}
const style=JSON.parse(readFileSync('../reliq/public/rail-control-style.json'))
style.layers=style.layers.filter(l=>l.type!=='symbol')
delete style.sprite
delete style.glyphs
const files={
  '/':['text/html','<!doctype html><style>body{margin:0}#map{width:1600px;height:900px}</style><div id="map"></div><script src="/map.js"></script><script src="/render.js"></script>'],
  '/map.js':['text/javascript',readFileSync('../reliq/node_modules/maplibre-gl/dist/maplibre-gl.js')],
  '/render.js':['text/javascript',readFileSync('tools/render.js')],
  '/config':['application/json',JSON.stringify({...config,style,trains:JSON.parse(readFileSync(snapshot))})]
}
let child
function finish(code){
  child?.kill()
  server.close()
  process.exit(code)
}
const server=createServer(async(req,res)=>{
  const path=req.url
  if(files[path]){res.setHeader('content-type',files[path][0]);return res.end(files[path][1])}
  if(req.method!=='POST'||req.headers.origin!==origin) {res.writeHead(404);return res.end()}
  const chunks=[]
  for await (const chunk of req) chunks.push(chunk)
  const data=Buffer.concat(chunks)
  if(path==='/labels'){
    writeFileSync('media/labels.js','export const labels = '+JSON.stringify(JSON.parse(data))+'\n')
  } else if(/^\/(?:demo|infra|shot|frame)\d{1,4}\.(jpg|json)$/.test(path)) {
    writeFileSync(out+path,data)
    if(path.endsWith('.jpg')&&(!count||parseInt(path.slice(6))%20===0)) console.log(path, new Date().toISOString())
  } else console.log(String(data).split('?')[0].slice(0,240))
  res.end('ok')
  if(path==='/done'||path==='/error')finish(path==='/done'?0:1)
})
server.listen(0,'127.0.0.1')
await new Promise(r=>server.once('listening',r))
const origin='http://127.0.0.1:'+server.address().port
child=spawn(process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',[
  '--headless=new','--no-first-run','--disable-default-apps','--no-default-browser-check','--enable-unsafe-swiftshader',
  '--disable-background-timer-throttling','--disable-renderer-backgrounding','--window-size=1600,900',
  '--user-data-dir='+resolve('.taste-skill/renderer'),origin
],{windowsHide:true,stdio:'ignore'})
child.on('exit',()=>finish(1))
setTimeout(()=>finish(1),count?900000:160000)
