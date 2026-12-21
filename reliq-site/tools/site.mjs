import {copyFileSync, existsSync, statSync, createReadStream, mkdirSync, readdirSync} from 'node:fs'
import {createServer} from 'node:http'
import {join, resolve, extname, sep} from 'node:path'
import {saveSubscription} from './subscriptions.mjs'

const mode = process.argv[2]
const app = resolve('../reliq/dist')
const site = resolve(mode === 'preview' ? 'dist' : '.')
const files = ['index.html','site.css','site.js','media','kit']
if (mode !== 'preview' && !existsSync(join(app,'index.html'))) {
  throw Error('Сначала соберите приложение в ../reliq через npm run build')
}
function copy(src,dest) {
  const info=statSync(src)
  if(info.isFile())return copyFileSync(src,dest)
  mkdirSync(dest,{recursive:true})
  for(const name of readdirSync(src))copy(join(src,name),join(dest,name))
}
if (mode === 'build') {
  mkdirSync('dist/app',{recursive:true})
  // Reliq uses absolute asset paths. Only the document itself moves to /app/.
  for (const name of readdirSync(app)) {
    if (files.includes(name) && name !== 'index.html') throw Error('Конфликт имён: '+name)
    copy(join(app,name),join('dist',name==='index.html'?'app':'',name))
  }
  for(const name of files) copy(name,join('dist',name))
  console.log('Готово: dist/')
} else {
  const types = {'.css':'text/css','.js':'text/javascript','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.mp4':'video/mp4','.jpg':'image/jpeg','.json':'application/json','.png':'image/png','.woff2':'font/woff2','.ttf':'font/ttf','.txt':'text/plain'}
  const port = Number(process.env.PORT || (mode === 'preview' ? 4180 : 5180))
  createServer(async (req,res)=>{
    const end = code => {res.writeHead(code);res.end()}
    try {
      if(req.url==='/api/subscriptions'){
        if(req.method!=='POST')return end(405)
        if(req.headers['content-type']!=='application/json')return end(415)
        if(req.headers.origin && new URL(req.headers.origin).host!==req.headers.host)return end(403)
        let body=''
        for await(const part of req.setEncoding('utf8')){
          body+=part
          if(body.length>1024)return end(413)
        }
        try {
          if(!saveSubscription(JSON.parse(body).email))return end(400)
        }catch(error){return end(error instanceof SyntaxError?400:500)}
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
        return res.end('{"saved":true}')
      }
      if(!['GET','HEAD'].includes(req.method)) return end(405)
      const path = new URL(req.url,'http://localhost').pathname.slice(1) || 'index.html'
      if(path.includes('..') || path.includes('%') || path.includes(':'))return end(404)
      const dashboard = /^app(\/|\/index\.html)?$/.test(path)
      const root = mode==='preview' || files.includes(path.split('/')[0]) ? site : app
      const file = resolve(root, dashboard ? mode==='preview'?'app/index.html':'index.html' : path)
      if(!file.startsWith(root+sep)||!existsSync(file)||!statSync(file).isFile())return end(404)
      const {size} = statSync(file)
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
      const start = range ? Number(range[1]) : 0
      const last = range?.[2] ? Math.min(size-1,Number(range[2])) : size-1
      if(start>last)return end(416)
      if(range)res.setHeader('Content-Range','bytes '+start+'-'+last+'/'+size)
      res.writeHead(range?206:200,{'Content-Type':types[extname(file)]||'application/octet-stream','Content-Length':last-start+1,'Accept-Ranges':'bytes'})
      if(req.method==='HEAD')return res.end()
      createReadStream(file,{start,end:last}).on('error',()=>res.destroy()).pipe(res)
    } catch {end(400)}
  }).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/'))
}
