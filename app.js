import { WARSAW, SPORT_NAMES as sportNames, SPORT_ICONS as sportIcons, AREA_BOXES as areaBoxes, placeFromElement, distanceKm, matchesPlace, matchSportFromSearch, clampMapBounds, makeAccuracyCircle } from './app-core.js';

const map = new maplibregl.Map({
  container: 'map', style: 'https://tiles.openfreemap.org/styles/bright',
  center: [WARSAW[1], WARSAW[0]], zoom: 12.5, maxPitch: 68, pitchWithRotate: true,
  attributionControl: false
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: '© <a href="https://openfreemap.org/">OpenFreeMap</a> · © <a href="https://openmaptiles.org/">OpenMapTiles</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>' }), 'bottom-left');

const state = { places: [], sport: 'all', area: 'all', location: WARSAW, search: '', markers: new Map(), selected: null, queryBox: '' };
let locationWatchId = null;
let userMarker = null;
let accuracyGeoJSON = { type: 'FeatureCollection', features: [] };
let mapRequestId = 0;
let mapRequestController = null;
const $ = id => document.getElementById(id);
const escapeHtml = s => String(s || '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

function ensureAccuracyLayer() {
  if (!map.getSource('user-accuracy')) map.addSource('user-accuracy', { type: 'geojson', data: accuracyGeoJSON });
  if (!map.getLayer('user-accuracy-fill')) map.addLayer({ id: 'user-accuracy-fill', type: 'fill', source: 'user-accuracy', paint: { 'fill-color': '#4285f4', 'fill-opacity': 0.1 } });
  if (!map.getLayer('user-accuracy-outline')) map.addLayer({ id: 'user-accuracy-outline', type: 'line', source: 'user-accuracy', paint: { 'line-color': '#4285f4', 'line-opacity': 0.35, 'line-width': 1.5 } });
}
map.on('style.load', ensureAccuracyLayer);

function isVisible(p) {
  return matchesPlace(p,{sport:state.sport,area:state.area,water:$('waterFilter').checked,sauna:$('saunaFilter').checked,jacuzzi:$('jacuzziFilter').checked,search:state.search});
}
function iconFor(p) { const key = p.sport.find(x => x !== 'other') || 'other'; return sportIcons[key] || '🏃'; }
function drawMarkers(list) {
  for (const marker of state.markers.values()) marker.remove();
  state.markers.clear();
  list.forEach(p => {
    const element = document.createElement('button');
    element.className = `sport-marker ${p.id === state.selected ? 'selected' : ''}`;
    element.type = 'button'; element.title = p.name;
    element.innerHTML = `<span>${iconFor(p)}</span>`;
    const popup = new maplibregl.Popup({ offset: 23, closeButton: true, closeOnClick: true }).setHTML(`<b>${escapeHtml(p.name)}</b><br>${escapeHtml(p.sport.map(s=>sportNames[s]).join(' · '))}<br>${escapeHtml(p.address || p.area)}`);
    const marker = new maplibregl.Marker({ element, anchor: 'bottom' }).setLngLat([p.lon,p.lat]).setPopup(popup).addTo(map);
    element.addEventListener('click', () => selectPlace(p.id, false));
    state.markers.set(p.id, marker);
  });
}
function render() {
  let list = state.places.filter(isVisible).sort((a,b) => distanceKm(a,state.location)-distanceKm(b,state.location));
  $('resultCount').textContent = `${list.length} ${list.length === 1 ? 'место' : 'мест на карте'}`;
  $('resultsTitle').textContent = state.sport === 'all' ? 'Места для спорта' : sportNames[state.sport] || 'Места для спорта';
  if (!state.places.length) { $('placeList').innerHTML = '<div class="empty">В этой области карты мест с такими параметрами не нашлось. Передвинь карту, чтобы посмотреть другие районы.</div>'; }
  else if (!list.length) { $('placeList').innerHTML = '<div class="empty">Совпадений нет. Попробуй убрать один из фильтров или посмотреть соседний район.</div>'; }
  else {
    $('placeList').innerHTML = list.slice(0,100).map(p => {
      const tags = [...p.sport.filter(s=>s!=='other').map(s=>sportNames[s]), ...p.amenities].slice(0,3);
      return `<article class="place-card ${p.id===state.selected?'selected':''}" data-id="${escapeHtml(p.id)}"><div class="place-icon">${iconFor(p)}</div><div class="place-info"><div class="place-name">${escapeHtml(p.name)}</div><div class="place-meta">${escapeHtml(p.address || p.area)}${p.address ? ` · ${escapeHtml(p.area)}` : ''}</div><div class="tag-row">${(tags.length ? tags : ['Место спорта']).map(x=>`<span class="tag ${p.amenities.includes(x)?'green':''}">${escapeHtml(x)}</span>`).join('')}</div></div><div class="place-distance">${distanceKm(p,state.location).toFixed(1)} км</div></article>`;
    }).join('');
    document.querySelectorAll('.place-card').forEach(el => el.addEventListener('click', () => selectPlace(el.dataset.id, true)));
  }
  drawMarkers(list);
}
function selectPlace(id, pan) {
  state.selected = id;
  const p = state.places.find(x=>x.id===id);
  if (!p) return;
  if (pan) map.flyTo({ center: [p.lon,p.lat], zoom: 15, speed: 1.15, curve: 1.4 });
  document.querySelectorAll('.place-card').forEach(el=>el.classList.toggle('selected',el.dataset.id===id));
  for (const [markerId, marker] of state.markers) marker.getElement().classList.toggle('selected', markerId===id);
  if (pan) state.markers.get(id)?.togglePopup();
}
async function loadPlaces(force=false) {
  if (!map.loaded()) return;
  const bounds=map.getBounds();
  const box=clampMapBounds({south:bounds.getSouth(),west:bounds.getWest(),north:bounds.getNorth(),east:bounds.getEast()})?.join(',');
  if(!box){$('statusText').textContent='Передвинь карту в район Варшавы и пригородов';return;}
  if(!force&&state.queryBox===box)return;
  state.queryBox=box;
  const requestId=++mapRequestId;
  mapRequestController?.abort();
  mapRequestController=new AbortController();
  if(!state.places.length){$('placeList').innerHTML='<div class="loading"><span class="spinner"></span> Ищем места в видимой области карты…</div>';}
  $('statusText').textContent='Ищем места в этой области карты…';
  try {
    const response = await fetch(`/api/places?bbox=${encodeURIComponent(box)}`,{signal:mapRequestController.signal});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error||'Сервис карты временно недоступен.');
    if(requestId!==mapRequestId)return;
    state.places = (data.elements || []).map(placeFromElement).filter(Boolean);
    render();
    $('statusText').textContent = 'OpenStreetMap · найдено в области карты';
  } catch (e) {
    if(e.name==='AbortError'||requestId!==mapRequestId)return;
    state.queryBox='';
    if(!state.places.length)$('placeList').innerHTML=`<div class="empty">${escapeHtml(e.message)}<br><br><button class="nearby" id="retry">Повторить поиск здесь</button></div>`;
    $('retry')?.addEventListener('click',()=>loadPlaces(true));
    $('resultCount').textContent=state.places.length?`${state.places.length} · область не обновилась`:'Карта временно недоступна';
    $('statusText').textContent='Не удалось обновить список мест';
  }
}
function setSport(key) {
  state.sport = key;
  document.querySelectorAll('.chip').forEach(el=>el.classList.toggle('active',el.dataset.sport===key));
  render();
}
function openDrawer() { $('aiDrawer').classList.add('open'); $('drawerBackdrop').classList.add('open'); setTimeout(()=>$('chatInput').focus(),200); }
function closeDrawer() { $('aiDrawer').classList.remove('open'); $('drawerBackdrop').classList.remove('open'); }
function addMessage(text, user=false) { const div=document.createElement('div'); div.className=user?'user-message':'bot-message'; div.textContent=text; $('chatBody').append(div); $('chatBody').scrollTop=$('chatBody').scrollHeight; }
async function askAI(question) {
  addMessage(question,true);
  const waiting=document.createElement('div'); waiting.className='bot-message'; waiting.textContent='Подбираю варианты…'; $('chatBody').append(waiting);
  try {
    const matches=state.places.filter(isVisible).slice(0,60).map(p=>({name:p.name,sports:p.sport.map(s=>sportNames[s]),amenities:p.amenities,address:p.address||p.area}));
    const response=await fetch('/api/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question,places:matches,filters:{sport:state.sport,area:state.area,water:$('waterFilter').checked,sauna:$('saunaFilter').checked,jacuzzi:$('jacuzziFilter').checked}})});
    const data=await response.json(); waiting.remove(); addMessage(data.answer||data.error||'Не получилось ответить.');
  } catch { waiting.remove(); addMessage('Не получилось связаться с AI. Проверь, что сервер запущен и OpenAI подключён.'); }
}
document.querySelectorAll('.chip').forEach(el=>el.addEventListener('click',()=>setSport(el.dataset.sport)));
document.querySelectorAll('.area').forEach(el=>el.addEventListener('click',()=>{state.area=el.dataset.area;document.querySelectorAll('.area').forEach(x=>x.classList.toggle('active',x===el));if(state.area!=='all'){const b=areaBoxes[state.area];if(b)map.fitBounds([[b[1],b[0]],[b[3],b[2]]],{padding:55,duration:900});}else map.flyTo({center:[WARSAW[1],WARSAW[0]],zoom:10,duration:900});render();}));
['waterFilter','saunaFilter','jacuzziFilter'].forEach(id=>$(id).addEventListener('change',render));
function doSearch(){state.search=$('searchInput').value;const found=matchSportFromSearch(state.search);if(found)setSport(found);else render();}
$('searchButton').addEventListener('click',doSearch);$('searchInput').addEventListener('keydown',e=>{if(e.key==='Enter')doSearch()});$('searchInput').addEventListener('input',()=>{if(!$('searchInput').value) {state.search='';render();}});
$('nearMe').addEventListener('click',()=>{
  if(locationWatchId!==null){
    navigator.geolocation.clearWatch(locationWatchId); locationWatchId=null; state.location=WARSAW; accuracyGeoJSON={type:'FeatureCollection',features:[]};
    userMarker?.remove(); userMarker=null; map.getSource('user-accuracy')?.setData(accuracyGeoJSON);
    $('nearMe').classList.remove('tracking'); $('nearMe').textContent='◎ Рядом со мной'; $('statusText').textContent='Варшава и пригороды'; render(); return;
  }
  if(!navigator.geolocation){$('statusText').textContent='Геолокация недоступна в этом браузере';return;}
  $('nearMe').textContent='◌ Определяем…';
  locationWatchId=navigator.geolocation.watchPosition(pos=>{
    const {latitude,longitude,accuracy}=pos.coords, first=!userMarker;
    state.location=[latitude,longitude]; accuracyGeoJSON=makeAccuracyCircle(latitude,longitude,accuracy||50);
    const source=map.getSource('user-accuracy'); if(source)source.setData(accuracyGeoJSON);
    if(!userMarker){const element=document.createElement('div');element.className='user-location-marker';element.title='Ваша текущая позиция';userMarker=new maplibregl.Marker({element,anchor:'center'}).setLngLat([longitude,latitude]).addTo(map);}
    else userMarker.setLngLat([longitude,latitude]);
    if(first)map.flyTo({center:[longitude,latitude],zoom:14,speed:1.15});
    $('nearMe').classList.add('tracking'); $('nearMe').textContent='● Живая локация'; $('statusText').textContent=`Рядом с вами · точность ±${Math.round(accuracy||0)} м`; render();
  },err=>{
    locationWatchId=null; $('nearMe').classList.remove('tracking'); $('nearMe').textContent='◎ Рядом со мной';
    $('statusText').textContent=err.code===1?'Разреши доступ к геолокации в браузере':'Не удалось определить локацию';
  },{enableHighAccuracy:true,maximumAge:10000,timeout:15000});
});
$('recenter').addEventListener('click',()=>{state.location=WARSAW;state.area='all';document.querySelectorAll('.area').forEach(x=>x.classList.toggle('active',x.dataset.area==='all'));map.flyTo({center:[WARSAW[1],WARSAW[0]],zoom:12.5,bearing:0,pitch:0,duration:900});$('tiltMap').classList.remove('active');});
$('styleToggle').addEventListener('click',e=>{e.stopPropagation();$('styleMenu').classList.toggle('open');});
document.querySelectorAll('.style-option').forEach(button=>button.addEventListener('click',()=>{const style=button.dataset.style;map.setStyle(`https://tiles.openfreemap.org/styles/${style}`);document.querySelectorAll('.style-option').forEach(item=>item.classList.toggle('active',item===button));$('styleMenu').classList.remove('open');}));
document.addEventListener('click',e=>{if(!$('styleMenu').contains(e.target)&&!$('styleToggle').contains(e.target))$('styleMenu').classList.remove('open');});
$('tiltMap').addEventListener('click',()=>{const active=$('tiltMap').classList.toggle('active');map.easeTo({pitch:active?54:0,bearing:active?-18:0,duration:900});});
$('fullscreenMap').addEventListener('click',async()=>{const frame=document.querySelector('.map-frame');if(!document.fullscreenElement){await frame.requestFullscreen?.();}else await document.exitFullscreen?.();setTimeout(()=>map.resize(),100);});
$('aiOpen').addEventListener('click',openDrawer);$('closeDrawer').addEventListener('click',closeDrawer);$('drawerBackdrop').addEventListener('click',closeDrawer);
document.querySelectorAll('.suggestions button').forEach(b=>b.addEventListener('click',()=>{$('chatInput').value=b.textContent;$('chatForm').requestSubmit();}));
$('chatForm').addEventListener('submit',e=>{e.preventDefault();const q=$('chatInput').value.trim();if(!q)return;$('chatInput').value='';askAI(q);});
function settingsOpen(){ $('settingsModal').classList.add('open'); }
function settingsClose(){ $('settingsModal').classList.remove('open'); }
['settingsButton','footerSettings'].forEach(id=>$(id).addEventListener('click',settingsOpen));$('closeSettings').addEventListener('click',settingsClose);$('doneSettings').addEventListener('click',settingsClose);$('settingsModal').addEventListener('click',e=>{if(e.target===$('settingsModal'))settingsClose();});
fetch('/api/status').then(r=>r.json()).then(d=>{const el=$('keyStatus');el.classList.toggle('ready',d.aiReady);el.innerHTML=`<span class="status-light"></span><span>${d.aiReady?'OpenAI подключён — AI-гид готов':'Ключ не настроен — добавь OPENAI_API_KEY на сервере'}</span>`;if(!d.aiReady)document.querySelector('.privacy-note').textContent='Для ответов AI сначала подключи OPENAI_API_KEY.';}).catch(()=>{});
map.on('load',()=>{ensureAccuracyLayer();loadPlaces();});
map.on('moveend',()=>loadPlaces());
