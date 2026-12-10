const prefix='dapetco:'+self.registration.scope+':'
const cacheName=prefix+'__VERSION__'
const files="__FILES__"
const urls=new Set(Array.from(files,path=>new URL(path,self.registration.scope).href))
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(cacheName)
 await cache.addAll(Array.from(urls,url=>new Request(url,{cache:'reload'})))
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==cacheName)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return
 const url=new URL(event.request.url)
 const entry=new URL('index.html',self.registration.scope).href
 const target=event.request.mode==='navigate' && [self.registration.scope,entry].includes(url.origin+url.pathname)?entry:url.href
 if(urls.has(target))event.respondWith((async()=> (await (await caches.open(cacheName)).match(target))??fetch(event.request))())
})
self.addEventListener('message',event=>event.waitUntil((async()=>{
 if(event.data==='VERIFY'){
  const keys=await (await caches.open(cacheName)).keys()
  const stored=new Set(keys.map(r=>r.url))
  event.ports[0]?.postMessage(Array.from(urls).every(u=>stored.has(u)))
 }
 if(event.data==='APPLY'){
  const tabs=(await self.clients.matchAll({includeUncontrolled:true,type:'window'})).filter(c=>c.url.startsWith(self.registration.scope))
  if(tabs.length===1&&tabs[0].id===event.source.id){event.ports[0].postMessage(true);await self.skipWaiting()}
  else event.ports[0].postMessage(false)
 }
})()))
