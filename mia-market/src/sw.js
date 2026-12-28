const version='shopping-v1.3.0'
const files=['/','/style.css','/model.js','/catalog.js','/app.js','/theme.js','/icon.png','/manifest.webmanifest']
self.oninstall=e=>e.waitUntil(caches.open(version).then(c=>c.addAll(files.map(path=>new Request(path,{cache:'reload'})))).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('shopping-')&&k!==version).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))
self.onfetch=e=>{
 const u=new URL(e.request.url)
 if(e.request.method==='GET'&&u.origin===location.origin&&files.includes(u.pathname))
 e.respondWith(caches.open(version).then(async c=>await c.match(u.pathname)||fetch(e.request)))
}
