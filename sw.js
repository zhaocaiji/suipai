// Bump the cache version together with any application file changes.
const id='suipai-public-camera-v2'
const assets=['./','./app.js','./icon.png','./app.webmanifest']
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(id)
  await cache.addAll(assets.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'})))
  await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim()
  for(const key of await caches.keys()){
    if(key.startsWith('suipai-public-camera-v')&&key!==id)await caches.delete(key)
  }
})()))
self.addEventListener('fetch',event=>{
  const request=event.request
  if(request.method!=='GET'||!request.url.startsWith(self.registration.scope))return
  event.respondWith((async()=>{
    const cache=await caches.open(id)
    const cached=await cache.match(request,{ignoreSearch:true})
    if(cached)return cached
    return fetch(request)
  })())
})
