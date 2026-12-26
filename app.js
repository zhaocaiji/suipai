'use strict'
const $=id=>document.getElementById(id)
const live=$('live'), result=$('result'), draft=$('draft')
const publicLink=new URL('./',location.href).href
if(/MicroMessenger|Weibo|BytedanceWebview|Aweme|FBAN|Instagram/i.test(navigator.userAgent)){
  $('hint').hidden=false
  $('hint').textContent='拍摄前请点右上角菜单，选择在浏览器中打开。iPhone 请选 Safari。'
}
$('sendLink').onclick=async()=>{
  try{
    if(navigator.share){await navigator.share({title:'随拍相机',text:'打开就能边看稿边拍视频，文稿和录像都在本机处理。',url:publicLink});return}
    await navigator.clipboard.writeText(publicLink)
    $('sendLink').textContent='已复制'
    setTimeout(()=>$('sendLink').textContent='分享',1800)
  }catch(e){if(e.name!=='AbortError')prompt('复制链接分享',publicLink)}
}
const sample='看着镜头，慢慢说。\n想象一下，镜头那边\n坐着一位老朋友。\n今天，你最想和他\n分享哪件事？'
let cfg={draft:sample,speed:220,font:27,lines:5,delay:3},undo='',n=0
try{Object.assign(cfg,JSON.parse(localStorage.suipaiCameraV1||'{}'))}catch{}
function refresh(){
  for(const k in cfg)cfg[k]=k==='draft'?draft.value:+$(k).value
  n=Array.from(cfg.draft.replace(/\s/g,'')).length
  $('clear').textContent=cfg.draft?'清空':undo?'撤销':'示例'
  $('stat').textContent=n?n+' 字 · 约 '+Math.ceil(n*60/cfg.speed)+' 秒':'无提词拍摄'
  $('lineCount').textContent=cfg.lines+' 行'
  $('size').textContent=cfg.font+' px'
  $('rate').textContent=$('pace').textContent=cfg.speed+' 字/分'
  try{localStorage.suipaiCameraV1=JSON.stringify(cfg)}catch{$('stat').textContent+=' · 无法保存草稿'}
}
for(const k in cfg){$(k).value=cfg[k];$(k).oninput=refresh}
$('clear').onclick=()=>{if(draft.value){undo=draft.value;draft.value='';draft.focus()}else{draft.value=undo||sample;undo=''}refresh()}
refresh()
let stream,recorder,parts=[],file,url,facing='user',mode='home',lock,timer,t0,frame,progress=0,last,moving=false,interrupted=false
function screen(id){for(const k of ['home','shoot','review'])$(k).hidden=k!==id}
function freeCamera(){
  clearTimeout(timer);cancelAnimationFrame(frame)
  if(stream)stream.getTracks().forEach(t=>t.stop())
  live.srcObject=null;stream=null
  if(lock)lock.release().catch(()=>{})
  lock=null
}
function home(error){
  freeCamera();mode='home';screen('home')
  $('open').disabled=false
  $('message').className=error?'error':''
  $('message').textContent=error||'提词只在屏幕上显示，视频不会上传。'
}
function controls(){
  const ready=mode==='preview'
  $('back').disabled=$('flip').disabled=!ready
  $('rec').disabled=mode==='finish'
  $('rec').classList.toggle('stop',!ready)
  $('rec').setAttribute('aria-label',ready?'开始录像':mode==='delay'?'取消倒计时':'结束录像')
  $('pause').disabled=!ready&&mode!=='record'
  $('pause').textContent=moving?'暂停提词':progress>=1?'重读':progress>0?'继续提词':ready?'试读':'滚动'
  $('time').classList.toggle('red',mode==='record')
  if(ready)$('time').textContent='准备拍摄'
}
function render(){
  const step=cfg.font*1.5,h=$('words').offsetHeight
  const offset=Math.max(0,Math.min(h-step,h*progress-step*.5))
  $('words').style.transform='translateY(-'+offset+'px)'
  $('bar').style.width=(progress*100)+'%'
}
const grip=$('grip'),footer=document.querySelector('footer')
let resizeDrag=null
function fitPrompt(){
  if($('shoot').hidden||$('box').hidden)return
  const rect=$('box').getBoundingClientRect(),panel=footer.getBoundingClientRect()
  const bottom=panel.left>=rect.right?$('shoot').clientHeight-rect.top:panel.top-6
  const chrome=rect.height-$('window').getBoundingClientRect().height
  const step=parseFloat(getComputedStyle($('words')).lineHeight)
  const max=Math.max(1,Math.min(10,Math.floor((bottom-rect.top-chrome)/step)))
  const shown=Math.min(max,cfg.lines)
  $('window').style.height=(step*shown)+'px'
  $('visibleLines').textContent=shown+' 行'
  grip.setAttribute('aria-valuemin',Math.min(2,max))
  grip.setAttribute('aria-valuemax',max)
  grip.setAttribute('aria-valuenow',shown)
  grip.setAttribute('aria-valuetext',shown+' 行')
  render()
}
function setLines(value){
  const max=Number(grip.getAttribute('aria-valuemax'))
  if(max<2)return
  const next=Math.max(2,Math.min(max,value))
  if(next===Number(grip.getAttribute('aria-valuenow')))return
  $('lines').value=next
  refresh()
  fitPrompt()
}
grip.onpointerdown=e=>{
  if(!e.isPrimary)return
  grip.setPointerCapture(e.pointerId)
  resizeDrag={id:e.pointerId,y:e.clientY,lines:Number(grip.getAttribute('aria-valuenow'))}
}
grip.onpointermove=e=>{
  if(!resizeDrag||resizeDrag.id!==e.pointerId)return
  setLines(resizeDrag.lines+Math.round((e.clientY-resizeDrag.y)/(cfg.font*1.5)))
}
grip.onlostpointercapture=()=>{resizeDrag=null}
grip.onkeydown=e=>{
  const delta={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1}[e.key]
  if(delta){e.preventDefault();setLines(Number(grip.getAttribute('aria-valuenow'))+delta)}
}
window.addEventListener('resize',fitPrompt)
if(window.ResizeObserver)new ResizeObserver(fitPrompt).observe(footer)
function loop(now){
  if(moving&&n){
    progress=Math.min(1,progress+Math.max(0,now-last)*cfg.speed/(60000*n))
    render()
    if(progress>=1){moving=false;controls()}
  }
  last=now
  if(mode==='record'){
    const s=Math.max(0,Math.floor((now-t0)/1000))
    $('time').textContent='● '+String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')
  }
  frame=requestAnimationFrame(loop)
}
async function awake(){
  try{const req=await navigator.wakeLock.request('screen');if(stream)lock=req;else req.release()}catch{}
}
async function camera(){
  refresh();freeCamera();mode='opening';$('open').disabled=true;$('rec').disabled=$('flip').disabled=$('back').disabled=true
  $('message').textContent='正在打开镜头，请允许相机和麦克风权限…'
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)return home('请用新版 Safari 打开安全链接。')
  try{
    stream=await navigator.mediaDevices.getUserMedia({audio:true,video:{facingMode:{ideal:facing},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30}}})
    live.srcObject=stream;live.muted=true;live.style.transform=(stream.getVideoTracks()[0].getSettings().facingMode||facing)==='user'?'scaleX(-1)':''
    screen('shoot')
    await live.play()
    if(document.hidden)return home('请重新打开相机。')
    for(const t of stream.getTracks())t.onended=()=>interrupt('摄像头或麦克风连接中断。')
    mode='preview';$('count').textContent='';$('box').hidden=$('tools').hidden=!n
    $('box').style.setProperty('--fs',cfg.font+'px')
    $('words').textContent=cfg.draft.trim()
    moving=false;progress=0;controls();fitPrompt();last=performance.now();frame=requestAnimationFrame(loop);awake()
  }catch(e){
    home(e.name==='NotAllowedError'?'请在 Safari 的网站设置中允许相机和麦克风，再点打开相机。':'相机未能启动。请关闭占用镜头的应用，再试一次。'+e.name)
  }
}
$('open').onclick=camera
$('flip').onclick=()=>{facing=facing==='user'?'environment':'user';camera()}
$('back').onclick=()=>home()
$('pause').onclick=()=>{if(progress>=1)progress=0;moving=!moving;controls()}
$('slower').onclick=()=>{$('speed').value=cfg.speed-10;refresh()}
$('faster').onclick=()=>{$('speed').value=cfg.speed+10;refresh()}
let drag
$('window').onpointerdown=e=>{
  drag={y:e.clientY,p:progress,resume:moving}
  moving=false;e.currentTarget.setPointerCapture(e.pointerId)
}
$('window').onpointermove=e=>{
  if(!drag)return
  progress=Math.max(0,Math.min(1,drag.p+(drag.y-e.clientY)/$('words').offsetHeight));render()
}
$('window').onlostpointercapture=()=>{if(drag){moving=drag.resume;drag=null;controls()}}
function record(){
  try{
    if(!stream||stream.getTracks().some(t=>t.readyState!=='live'||t.muted))throw Error('镜头或麦克风不可用')
    const mime=['video/mp4;codecs=avc1,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))
    try{recorder=new MediaRecorder(stream,mime?{mimeType:mime}:{})}catch{recorder=new MediaRecorder(stream)}
    parts=[];interrupted=false
    recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
    recorder.onstop=review
    recorder.onerror=()=>{interrupted=true;if(mode==='record')stop()}
    recorder.start(1000)
    mode='record';t0=performance.now();last=t0;moving=!!n;controls()
  }catch(e){home('录制启动失败，请重新打开相机。'+e.message)}
}
function delay(sec){
  $('count').textContent=sec||''
  if(sec>0)timer=setTimeout(()=>delay(sec-1),1000)
  else record()
}
function stop(){
  mode='finish';moving=false;controls();$('time').textContent='正在整理视频…'
  if(recorder.state!=='inactive')recorder.stop()
}
$('rec').onclick=()=>{
  if(mode==='preview'){mode='delay';moving=false;progress=0;render();controls();delay(cfg.delay)}
  else if(mode==='delay'){clearTimeout(timer);$('count').textContent='';mode='preview';controls()}
  else if(mode==='record')stop()
}
function interrupt(msg){
  if(mode==='record'){interrupted=true;stop()}
  else if(mode==='preview'||mode==='delay')home(msg)
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)interrupt('离开页面后已关闭镜头，请重新打开。')})
let useShare=false
function review(){
  freeCamera()
  if(!parts.length)return home('没有收到录像数据。请试录至少 3 秒。')
  const type=(parts[0].type||recorder.mimeType||'video/mp4').split(';')[0]
  file=new File(parts,['随拍-'+Date.now()+(type.includes('webm')?'.webm':'.mp4')],{type})
  parts=[];recorder=null;url=URL.createObjectURL(file);result.src=url;result.load()
  try{useShare=!!navigator.share && (!navigator.canShare || navigator.canShare({files:[file]}))}
  catch{useShare=false}
  const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
  const hint=useShare?(apple?'点保存后，在系统菜单中选「存储视频」。':'在系统菜单中选择保存位置。'):'视频将下载到浏览器的下载文件夹。'
  $('reason').textContent=(interrupted?'录制被中断，请检查片段。':'')+hint
  mode='review';screen('review')
}
function leave(){
  if(!confirm('已保存视频吗？继续将清除当前页面中的录像。'))return false
  result.pause();result.removeAttribute('src');result.load();URL.revokeObjectURL(url);file=null
  return true
}
$('again').onclick=()=>{if(leave())camera()}
$('return').onclick=()=>{if(leave())home()}
function download(){const a=document.createElement('a');a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove()}
$('share').onclick=async()=>{
  result.pause()
  if(!useShare){download();return}
  try{
    await navigator.share({files:[file]})
  }catch(e){
    if(e.name==='AbortError')return
    useShare=false
    $('reason').textContent='无法打开系统菜单。再点一次「保存视频」可下载到文件。'
  }
}
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{
  $('offline').textContent='离线缓存已就绪 · 可添加到主屏幕'
}).catch(()=>{$('offline').textContent='未能缓存，重新打开时需要联网。'})
