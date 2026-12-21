import {readFileSync, writeFileSync, copyFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
const frames='.taste-skill/frames/'
const count=252
const fps=25
const coords=[]
for(let i=0;i<count;i++){
 const path=frames+'frame'+String(i).padStart(4,'0')
 if(i>0&&i<count-1)copyFileSync(path+'.jpg',frames+'frame'+String(2*count-2-i).padStart(4,'0')+'.jpg')
 if(i%10===0||i===count-1){
  const trains=JSON.parse(readFileSync(path+'.json'))
  coords.push([i,...[26,966].flatMap(id=>{const {x,y}=trains.find(t=>t[0]===id)[2];return [+x.toFixed(2),+y.toFixed(2)]})])
 }
}
writeFileSync('media/markers.js','export const positions = '+JSON.stringify(coords)+'\n')
function encode(input,opts,output){
 const r=spawnSync(process.env.FFMPEG||'ffmpeg',['-hide_banner','-loglevel','error','-y',...input,...opts,'media/'+output],{stdio:'inherit'})
 if(r.status!==0) throw r.error||Error(output)
}
encode(['-framerate',String(fps),'-i',frames+'frame%04d.jpg'],['-frames:v',String(2*count-2),'-pix_fmt','yuv420p','-c:v','libx264','-preset','medium','-crf','20','-movflags','+faststart'],'helsinki.mp4')
for(const [name,file] of [['helsinki','frame0000'],['central','shot0003']])
 encode(['-i',frames+file+'.jpg'],['-q:v','3'],name+'.jpg')
for(const n of [0,1,2])
 encode(['-i',frames+'infra000'+n+'.jpg'],['-vf','scale=1280:-1','-q:v','3'],'layer-'+n+'.jpg')
