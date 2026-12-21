const send=(name,body)=>fetch('/'+name,{method:'POST',body})
async function run(){
 const {style,trains,count,cameras,infra,layers,demo,route,labels}=await (await fetch('/config')).json()
 const [center,zoom,pitch,bearing]=cameras[0]
 const map=new maplibregl.Map({container:'map',style,center,zoom,pitch,bearing, maxPitch:85,interactive:false, attributionControl:false,pixelRatio:1, fadeDuration:0,canvasContextAttributes:{preserveDrawingBuffer:true,antialias:true}})
 let errors=0
 map.on('error',e=>{if(errors++<3)send('log',e.error.message)})
 await map.once('load')
 if(labels){
   const points=[]
   for(let i=0;i<252;i++){
     if(i%10 && i!==251)continue
     map.jumpTo({bearing:bearing+(cameras[1][3]-bearing)*(1-Math.cos(Math.PI*i/251))/2})
     points.push(labels.flatMap(pt=>{const {x,y}=map.project(pt);return [+x.toFixed(2),+y.toFixed(2)]}))
   }
   await send('labels',JSON.stringify(points))
   return send('done','Projected')
 }
 await send('log','Loaded '+trains.length+' trains')
 // Hide coincident markers in the station yard at this scale.
 const shown=[]
 for(const t of trains.sort((a,b)=>b.speed-a.speed)){
   const point=map.project(t.location.coordinates)
   if(shown.every(p=>p.dist(point)>65))shown.push(point)
   else t.hidden=true
 }
 const features=trains.filter(t=>!infra&&!t.hidden&&!demo).map(t=>({type:'Feature',geometry:t.location,properties:{id:t.trainNumber}}))
 map.addSource('trains',{type:'geojson',data:{type:'FeatureCollection',features}})
 for(const [id,r,opacity,stroke] of [['halo',19,.23,0],['dot',7.5,1,1.6]])map.addLayer({id,source:'trains',type:'circle',paint:{'circle-color':'#ff9178','circle-opacity':opacity,'circle-radius':r,'circle-stroke-width':stroke,'circle-stroke-color':'#596a86'}})
 for(let i=0;i<(count||cameras.length);i++){
   const [center,zoom,pitch,angle]=cameras[count?0:i]
   const bearing=count?angle+(cameras[1][3]-angle)*(1-Math.cos(Math.PI*i/(count-1)))/2:angle
   map.jumpTo({center,zoom,pitch,bearing})
   if(infra){
    if(i>0){map.removeLayer('detail');map.removeSource('detail')}
    map.addSource('detail',{type:'geojson',data:layers[i]})
    map.addLayer(i===1
      ?{id:'detail',source:'detail',type:'circle',paint:{'circle-color':'#F3A6B8','circle-radius':13,'circle-stroke-color':'white','circle-stroke-width':3}}
      :{id:'detail',source:'detail',type:'line',layout:{'line-cap':'round'},paint:{'line-color':i?'#76CDB0':'#86B6F6','line-width':i?10:6}})
   }
   await map.once('idle')
   const path=(demo?'demo':infra?'infra':count?'frame':'shot')+String(i).padStart(4,'0')
   const img=await new Promise(resolve=>map.getCanvas().toBlob(resolve,'image/jpeg',.965))
   await send(path+'.jpg',img)
   if(demo){
    if(!i)await send(path+'.json',JSON.stringify(route.map(p=>map.project(p))))
   }else await send(path+'.json',JSON.stringify(trains.filter(t=>!t.hidden).map(t=>[t.trainNumber,t.speed,map.project(t.location.coordinates)])))
 }
 await send('done','Rendered')
}
run().catch(e=>send('error',String(e)))
