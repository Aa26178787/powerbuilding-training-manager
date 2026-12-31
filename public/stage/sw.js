/* 오프라인: 앱 파일은 새것을 먼저 찾고(최대 3초), 안 되면 저장해 둔 것을 쓴다. 글꼴과 아이콘은 저장한 것을 먼저 쓴다 */
var C='stage-gym-a17233e673',CORE=["./", "index.html", "style.css", "app.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "fonts/dohyeon.woff2", "fonts/pretendard-500.woff2", "fonts/pretendard-600.woff2", "fonts/pretendard-700.woff2"];
self.addEventListener('install',function(e){e.waitUntil(caches.open(C).then(function(c){return c.addAll(CORE.map(function(u){return new Request(u,{cache:'reload'})}))}).then(function(){return self.skipWaiting()}))});
self.addEventListener('activate',function(e){e.waitUntil(caches.keys().then(function(k){return Promise.all(k.filter(function(n){return n.indexOf('stage-gym-')===0&&n!==C}).map(function(n){return caches.delete(n)}))}).then(function(){return self.clients.claim()}))});
self.addEventListener('fetch',function(e){var q=e.request,u=new URL(q.url);if(q.method!=='GET'||u.origin!==location.origin)return;
 var put=function(r){if(r&&r.ok){var y=r.clone();caches.open(C).then(function(c){c.put(q,y)})}return r};
 if(/\/(fonts|icons)\//.test(u.pathname)){e.respondWith(caches.match(q).then(function(m){return m||fetch(q).then(put)}));return}
 e.respondWith(new Promise(function(ok,no){var done=0,old=function(){return caches.match(q,{ignoreSearch:true}).then(function(m){return m||(q.mode==='navigate'?caches.match('index.html'):null)})},t=setTimeout(function(){old().then(function(m){if(m&&!done){done=1;ok(m)}})},3000);
  fetch(q,{cache:'no-cache'}).then(function(r){clearTimeout(t);put(r);if(!done){done=1;ok(r)}}).catch(function(x){clearTimeout(t);old().then(function(m){if(!done){done=1;m?ok(m):no(x)}})})}))});
