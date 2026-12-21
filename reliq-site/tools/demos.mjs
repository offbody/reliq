import {readFileSync,writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
const frames='.taste-skill/frames/demo'
const points=JSON.parse(readFileSync(frames+'0000.json'))
writeFileSync('media/route.js','export const route = "M'+points.map(({x,y})=>x.toFixed(1)+' '+y.toFixed(1)).join(' L')+'"\n')
function encode(input,opts,output){
 const r=spawnSync(process.env.FFMPEG||'ffmpeg',['-hide_banner','-loglevel','error','-y',...input,...opts,'media/'+output],{stdio:'inherit'})
 if(r.status!==0) throw r.error||Error(output)
}
encode(['-i',frames+'0000.jpg'],['-q:v','3'],'route.jpg')
encode(['-i',frames+'0001.jpg'],['-vf','scale=1056:594','-q:v','3'],'angle.jpg')
// Hold both endpoints, then reverse to make a seamless 8-second loop.
encode(['-framerate','20','-start_number','1','-i',frames+'%04d.jpg'],[
 '-filter_complex','[0:v]scale=1056:594,split[a][b];[a]tpad=start_mode=clone:start=20:stop_mode=clone:stop=20[f];[b]reverse,trim=start_frame=1:end_frame=60,setpts=PTS-STARTPTS[r];[f][r]concat=n=2:v=1:a=0,format=yuv420p',
 '-c:v','libx264','-crf','18','-movflags','+faststart'],'angle.mp4')
