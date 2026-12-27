'use strict'
const $=id=>document.getElementById(id)
const back=$('back'),front=$('front'),mix=$('mix'),ctx=mix.getContext('2d',{alpha:false})
const feeds=[back,front],button=$('record')
const clamp=x=>Math.max(0,Math.min(1,x))
let state='home',streams=[],tracks=[],mic,raf,started,lock,canvasStream,recorders=[],files=[],current=0
let latest=[0,0],counts=[0,0],callbacks=[],lastTimes=[],issue='',session=0
let pip={x:1,y:0,w:.34}
try{
 const saved=JSON.parse(localStorage.dualPip)
 if([saved.x,saved.y,saved.w].every(Number.isFinite))pip={x:clamp(saved.x),y:clamp(saved.y),w:Math.min(.6,Math.max(.2,saved.w))}
}catch{}
function remember(){try{localStorage.dualPip=JSON.stringify(pip)}catch{}}
function screen(id){for(const k of ['home','shoot','review'])$(k).hidden=id!==k}
function message(s,error=false){$('msg').textContent=s;$('msg').className=error?'warn':''}
function release(){
 session++
 cancelAnimationFrame(raf)
 if(lock)lock.release().catch(()=>{})
 lock=null
 feeds.forEach((v,i)=>{
  if(callbacks[i]!=null)v.cancelVideoFrameCallback?.(callbacks[i])
  v.srcObject=null
 })
 for(const s of [...streams,canvasStream])s?.getTracks().forEach(t=>t.stop())
 tracks=[];streams=[];callbacks=[];mic=null;canvasStream=null
}
function home(msg,error=false){
 state='home';release();screen('home')
 $('start').disabled=false;message(msg,error)
}
function box(){
 const w=mix.width,h=mix.height,p=Math.min(w,h)*.025
 const width=w*pip.w,height=Math.min(h*.72,width*1.28)
 return {x:p+(w-2*p-width)*pip.x,y:p+(h-2*p-height)*pip.y,width,height,p}
}
function cover(v,x,y,w,h){
 const scale=Math.max(w/v.videoWidth,h/v.videoHeight),cw=w/scale,ch=h/scale
 ctx.drawImage(v,(v.videoWidth-cw)/2,(v.videoHeight-ch)/2,cw,ch,x,y,w,h)
}
function paint(){
 if(feeds.some(v=>v.readyState<2||!v.videoWidth))return
 cover(back,0,0,mix.width,mix.height)
 const {x,y,width,height}=box()
 ctx.save()
 ctx.beginPath()
 if(ctx.roundRect)ctx.roundRect(x,y,width,height,Math.min(30,width*.12))
 else ctx.rect(x,y,width,height)
 ctx.clip();ctx.translate(x+width,y);ctx.scale(-1,1)
 cover(front,0,0,width,height)
 ctx.restore();ctx.lineWidth=4;ctx.strokeStyle='#ffffffed';ctx.stroke()
}
function layout(){
 const w=$('preview').clientWidth,h=$('preview').clientHeight,k=Math.min(w/mix.width,h/mix.height)
 mix.style.width=mix.width*k+'px';mix.style.height=mix.height*k+'px'
}
new ResizeObserver(layout).observe($('preview'))
let drag
function point(e){
 const r=mix.getBoundingClientRect()
 return [(e.clientX-r.left)*mix.width/r.width,(e.clientY-r.top)*mix.height/r.height]
}
mix.onpointerdown=e=>{
 if(!e.isPrimary)return
 const [x,y]=point(e),b=box()
 if(x<b.x-8||x>b.x+b.width+8||y<b.y-8||y>b.y+b.height+8)return
 drag={id:e.pointerId,dx:x-b.x,dy:y-b.y}
 mix.setPointerCapture(e.pointerId)
}
mix.onpointermove=e=>{
 if(drag?.id!==e.pointerId)return
 const [x,y]=point(e),{p,width,height}=box()
 pip.x=clamp((x-drag.dx-p)/(mix.width-2*p-width))
 pip.y=clamp((y-drag.dy-p)/(mix.height-2*p-height))
}
mix.onlostpointercapture=()=>{drag=null;remember()}
$('corner').onclick=()=>{
 const corners=[[1,0],[1,1],[0,1],[0,0]]
 const i=corners.findIndex(([x,y])=>x===Math.round(pip.x)&&y===Math.round(pip.y))
 ;[pip.x,pip.y]=corners[(i+1)%4];remember()
}
$('size').value=Math.round(pip.w*100)
$('percent').textContent=$('size').value+'%'
$('size').oninput=()=>{pip.w=+$('size').value/100;$('percent').textContent=$('size').value+'%'}
$('size').onchange=remember
const unsupported='这台设备或当前浏览器无法同时使用前后摄像头，已关闭镜头。'
function checkFrames(){
 feeds.forEach((v,i)=>{
  if(!v.requestVideoFrameCallback&&v.readyState>=2&&v.currentTime!==lastTimes[i]){
   lastTimes[i]=v.currentTime;counts[i]++;latest[i]=performance.now()
  }
 })
}
function watch(v,i,token){
 if(!v.requestVideoFrameCallback)return
 const tick=()=>{
  if(session!==token)return
  latest[i]=performance.now();counts[i]++
  callbacks[i]=v.requestVideoFrameCallback(tick)
 }
 callbacks[i]=v.requestVideoFrameCallback(tick)
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const live=t=>t.readyState==='live'&&!t.muted&&t.enabled
async function concurrent(token){
 counts=[0,0];latest=[0,0];lastTimes=[]
 feeds.forEach((v,i)=>watch(v,i,token))
 const begin=performance.now()
 while(session===token&&performance.now()-begin<5500){
  await sleep(100)
  if(session!==token)return false
  checkFrames()
  if(tracks.some(t=>t.readyState==='ended'))break
  if(performance.now()-begin>1250&&counts.every(n=>n>=6)&&latest.every(t=>performance.now()-t<500)&&tracks.every(live)&&live(mic))return true
 }
 return false
}
function interrupt(reason){
 if(state==='recording')finish(reason)
 else if(state==='preview')home(reason,true)
}
function loop(){
 if(!['preview','recording'].includes(state))return
 checkFrames()
 const now=performance.now()
 if(!tracks.every(live)||!live(mic)||latest.some(t=>now-t>2100))return interrupt('双摄画面或声音中断，已停止。')
 paint()
 if(state==='recording'){
  const t=Math.floor((now-started)/1000)
  $('clock').textContent='● '+Math.floor(t/60).toString().padStart(2,'0')+':'+String(t%60).padStart(2,'0')
 }
 raf=requestAnimationFrame(loop)
}
async function start(){
 if(state!=='home')return
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder||!mix.captureStream)return message('此浏览器不支持网页双摄录像。请用系统浏览器打开。',true)
 const token=++session
 state='opening';$('start').disabled=true;message('请允许访问相机和麦克风，正在检测两颗镜头…')
 try{
  for(const [i,facing] of ['environment','user'].entries()){
   const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{exact:facing},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:24,max:30}},audio:i===0})
   if(session!==token){stream.getTracks().forEach(t=>t.stop());return}
   streams.push(stream)
   const t=stream.getVideoTracks()[0],settings=t.getSettings()
   if(settings.facingMode&&settings.facingMode!==facing)throw Error(unsupported)
   if(i===1&&settings.deviceId&&settings.deviceId===tracks[0].getSettings().deviceId)throw Error(unsupported)
   tracks.push(t)
   const v=feeds[i];v.srcObject=new MediaStream([t]);v.muted=true
   v.play().catch(()=>{})
  }
  mic=streams[0].getAudioTracks()[0]
  if(!mic)throw Error('麦克风没有返回音频。')
  message('正在确认前后画面都在实时更新…')
  if(!await concurrent(token))throw Error(unsupported)
  if(token!==session)return
  if(document.hidden)throw Error('请保持页面在前台。')
  const landscape=back.videoWidth>back.videoHeight
  mix.width=landscape?1280:720;mix.height=landscape?720:1280
  state='preview';screen('shoot');layout();paint()
  $('clock').textContent='准备拍摄';$('clock').className=''
  button.disabled=false;button.className='';button.setAttribute('aria-label','开始录像')
  $('leave').disabled=false;$('tip').textContent='拖动自拍小窗，或点「换角」'
  loop()
  if(navigator.wakeLock)navigator.wakeLock.request('screen').then(l=>{if(session===token)lock=l;else l.release()}).catch(()=>{})
 }catch(e){
  if(token!==session)return
  let msg=unsupported
  if(e.name==='NotAllowedError')msg='请在浏览器设置中允许相机和麦克风，再试一次。'
  else if(e.name==='NotReadableError')msg='无法同时读取两颗镜头。请关闭其他相机应用后重试。'
  else if(e.name==='Error')msg=e.message
  home(msg,true)
 }
}
function makeRecorder(track,label,stamp,mime){
 const opts={videoBitsPerSecond:2500000,audioBitsPerSecond:96000}
 if(mime)opts.mimeType=mime
 const rec=new MediaRecorder(new MediaStream([track,mic]),opts)
 const chunks=[]
 let done
 const ended=new Promise(r=>done=r)
 rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
 rec.onerror=()=>interrupt('浏览器无法维持三路编码，请检查已录片段。')
 rec.onstop=()=>{
  done()
  if(state==='recording')finish('有一路提前停止，请检查片段。')
 }
 return {rec,ended,file(){
  if(!chunks.length)return null
  const type=(chunks[0].type||rec.mimeType).split(';')[0]
  const ext=type.includes('mp4')?'mp4':'webm'
  return {label,file:new File(chunks,['随拍-'+stamp+'-'+label+'.'+ext],{type})}
 }}
}
function record(){
 if(state!=='preview')return
 const stamp=Date.now()
 recorders=[]
 try{
  canvasStream=mix.captureStream(24)
  const mime=['video/mp4;codecs=avc1,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'].find(x=>MediaRecorder.isTypeSupported(x))
  const sources=[canvasStream.getVideoTracks()[0],...tracks]
  recorders=sources.map((t,i)=>makeRecorder(t,['合并','后摄','前摄'][i],stamp,mime))
  for(const r of recorders)r.rec.start(1000)
  started=performance.now();state='recording'
  $('clock').className='on';button.className='stop'
  button.setAttribute('aria-label','停止录像');$('leave').disabled=true
  $('tip').textContent='三路录制中 · 请保持页面在前台'
 }catch{
  for(const r of recorders)if(r.rec.state!=='inactive')r.rec.stop()
  recorders=[]
  home('此浏览器无法同时录制三条视频，已关闭镜头。',true)
 }
}
async function finish(reason=''){
 if(state!=='recording')return
 state='finishing';button.disabled=true;$('clock').textContent='整理中…'
 for(const r of recorders)if(r.rec.state!=='inactive')r.rec.stop()
 await Promise.race([Promise.all(recorders.map(r=>r.ended)),sleep(6000)])
 release()
 files=recorders.map(r=>r.file()).filter(Boolean)
 recorders=[]
 if(!files.length)return home('未收到可用的录像。当前设备可能不支持三路同时录制。',true)
 issue=reason||(files.length<3?'仅收到 '+files.length+' 条，请检查。':'')
 state='review';screen('review')
 $('heading').textContent='回看 · '+files.length+' 条'
 $('tabs').replaceChildren()
 files.forEach((entry,i)=>{
  const tab=document.createElement('button')
  tab.textContent=entry.label;tab.onclick=()=>select(i)
  $('tabs').append(tab);entry.url=URL.createObjectURL(entry.file)
 })
 select(0)
}
function multi(){
 try{return files.length>1&&!!navigator.share&&!!navigator.canShare?.({files:files.map(x=>x.file)})}catch{return false}
}
let singleOnly=false,downloadOnly=false
function select(i){
 current=i
 const {file,url}=files[i]
 $('result').src=url;$('result').load()
 Array.from($('tabs').children).forEach((b,k)=>b.classList.toggle('active',k===i))
 $('meta').textContent=file.name+' · '+(file.size/1048576).toFixed(1)+' MB'
 const all=!singleOnly&&multi()
 $('status').textContent=issue||(all?'在系统菜单里保存全部视频。离开前请确认已保存。':'切换上方标签，逐条保存。请勿刷新。')
 $('save').textContent=all?'保存全部 '+files.length+' 条':'保存'+files[i].label+'视频'
}
$('save').onclick=async()=>{
 $('result').pause()
 const all=!singleOnly&&multi(),entry=files[current]
 const data={files:all?files.map(x=>x.file):[entry.file]}
 try{
  if(!downloadOnly&&navigator.share&&navigator.canShare?.(data))await navigator.share(data)
  else{const a=document.createElement('a');a.href=entry.url;a.download=entry.file.name;document.body.append(a);a.click();a.remove()}
 }catch(e){
  if(e.name==='AbortError')return
  if(all){singleOnly=true;select(current)}
  else {downloadOnly=true;$('status').textContent='系统菜单不可用，再点一次保存可下载到文件。'}
 }
}
$('again').onclick=()=>{
 if(!confirm('已保存所有需要的片段吗？继续将清除本页录像。'))return
 $('result').pause();$('result').removeAttribute('src');$('result').load()
 files.forEach(x=>URL.revokeObjectURL(x.url));files=[];singleOnly=false;downloadOnly=false
 home('重新检测前后摄像头。');start()
}
$('start').onclick=start
$('leave').onclick=()=>{if(state==='preview')home('已关闭双摄。')}
button.onclick=()=>state==='recording'?finish():record()
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden)return
 if(state==='opening')home('已取消检测，请保持页面在前台。')
 else interrupt('离开页面，已停止双摄。')
})
