// "Near you" on the dashboard. The map loads with the page, showing the whole US. Places are searched only after
// the visitor enters a place or drops a pin. The place, pin and prices are never sent to analytics, saved or added to the URL.
import {CATEGORIES, rankFacilities, overpassQuery, parseOverpass, parseNominatim, viewbox, withinRadius, haversineKm,
  parseQuoteCents, formatCents, formatMiles, KM_PER_MILE, mapAppLinks, mapAppUrl} from './service-map.js?v=20261215-maps1';

const root = document.getElementById('storage-map');
const $ = id => document.getElementById(id);
const els = {
  load:$('map-load'), start:$('map-start'), layout:$('map-layout'), canvas:$('map-canvas'),
  query:$('map-query'), find:$('map-find'), radius:$('map-radius'), weight:$('map-weight'),
  status:$('map-status'), top:$('map-top'), list:$('map-list'), count:$('map-count'), all:$('map-all'), selected:$('map-selected'),
  hint:$('map-price-hint'), chips:[...document.querySelectorAll('#near-you [data-category]')]
};
const US_CENTER = [39.5, -98.35];
// Fetch once for the widest radius, then filter in the browser so radius changes and small pin moves are instant.
const FETCH_KM = 25 * KM_PER_MILE;
// Public Overpass servers are often busy or refuse some networks. Keep this list in step with the privacy page.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
let L, map, youMarker, loading;
let origin = null;
let category = 'storage';
let chosenByVisitor = false;
const caches = new Map();  // category -> {pool, center, source}
let searching = false;
const quotes = new Map();  // place id -> cents, kept across searches
let markers = new Map();
let selectedId = null;
let request = null;
let lastPlace = '';
let nominatimQueue = Promise.resolve();

const kind = () => CATEGORIES[category];
const cache = () => caches.get(category) ?? {pool:[], center:null, source:null};

function node(tag, props = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children.filter(child => child != null));
  return element;
}

function loadLeaflet() {
  document.head.append(node('link', {rel:'stylesheet', href:'/vendor/leaflet/leaflet.css'}));
  return new Promise((resolve, reject) => {
    const script = node('script', {src:'/vendor/leaflet/leaflet.js'});
    script.onload = () => resolve(window.L);
    script.onerror = () => reject(new Error('Leaflet failed to load'));
    document.head.append(script);
  });
}

const icon = type => L.divIcon({className:'map-pin ' + type, iconSize:null, html:'<span></span>'});

function status(text, tone = '', action = null) {
  els.status.replaceChildren(text, ...(action ? [' ', action] : []));
  els.status.dataset.tone = tone;
}

function retryButton() {
  const button = node('button', {type:'button', className:'text-link body-5', textContent:'Try again'});
  button.addEventListener('click', () => {
    caches.delete(category);
    findPlaces();
  });
  return button;
}

// Nominatim allows one request per second, so every call waits its turn.
function nominatim(params, signal) {
  const run = nominatimQueue.then(async () => {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.search = new URLSearchParams({format:'jsonv2', countrycodes:'us', ...params});
    const timeout = AbortSignal.timeout(8000);
    const response = await fetch(url, {credentials:'omit', signal:signal && AbortSignal.any ? AbortSignal.any([signal, timeout]) : timeout});
    if (!response.ok) throw new Error('search ' + response.status);
    return response.json();
  });
  nominatimQueue = run.catch(() => {}).then(() => new Promise(done => setTimeout(done, 1100)));
  return run;
}

// Ask the Overpass servers in a staggered race: the first valid answer wins and the rest are cancelled.
function overpass(query, signal) {
  return new Promise((resolve, reject) => {
    let failures = 0;
    let done = false;
    const controllers = [];
    const timers = [];
    const finish = (settle, value) => {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      controllers.forEach(controller => controller.abort());
      settle(value);
    };
    signal.addEventListener('abort', () => finish(reject, new DOMException('Aborted', 'AbortError')), {once:true});
    timers.push(setTimeout(() => finish(reject, new Error('Overpass timed out')), 9000));
    OVERPASS.forEach((endpoint, index) => timers.push(setTimeout(async () => {
      if (done) return;
      const controller = new AbortController();
      controllers.push(controller);
      try {
        const response = await fetch(endpoint, {method:'POST', credentials:'omit', signal:controller.signal, body:new URLSearchParams({data:query})});
        if (!response.ok) throw new Error('overpass ' + response.status);
        const json = await response.json();
        if (!Array.isArray(json?.elements) || /error/i.test(json.remark ?? '')) throw new Error('overpass error');
        finish(resolve, json);
      } catch {
        if (++failures === OVERPASS.length) finish(reject, new Error('No Overpass server answered'));
      }
    }, index * 1500)));
  });
}

function start() {
  loading ??= (async () => {
    els.load.disabled = true;
    L ??= await loadLeaflet();
    els.start.hidden = true;
    els.layout.hidden = false;
    map = L.map(els.canvas, {center:US_CENTER, zoom:4, scrollWheelZoom:false});
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom:19,
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    map.on('click', event => setOrigin(event.latlng));
    map.on('focus', () => map.scrollWheelZoom.enable());
    map.on('blur', () => map.scrollWheelZoom.disable());
    status('Click the map to drop your pin, or enter a ZIP code on the left.');
  })().catch(error => {
    loading = null;
    els.load.disabled = false;
    els.start.hidden = false;
    els.layout.hidden = true;
    throw error;
  });
  return loading;
}

function setOrigin(latlng, {zoom} = {}) {
  origin = {lat:latlng.lat, lng:latlng.lng};
  if (!youMarker) {
    youMarker = L.marker(latlng, {icon:icon('map-pin-you'), draggable:true, zIndexOffset:1000, title:'Your location', alt:'Your location'}).addTo(map);
    youMarker.bindTooltip('Your location');
    youMarker.on('dragend', () => setOrigin(youMarker.getLatLng()));
  } else {
    youMarker.setLatLng(latlng);
  }
  if (zoom) map.setView(latlng, zoom);
  findPlaces();
}

// Find the place typed in the input panel. Runs only when the visitor asks.
async function locate() {
  const text = els.query.value.trim();
  if (!text) {
    els.query.focus();
    return;
  }
  lastPlace = text;
  els.find.disabled = true;
  try {
    await start();
  } catch {
    els.find.disabled = false;
    return;
  }
  status('Finding that place…');
  try {
    const [place] = await nominatim({q:text, limit:'1'});
    if (!place) {
      status('No US place matched. Try a ZIP code or "city, state".', 'error');
      return;
    }
    setOrigin({lat:Number(place.lat), lng:Number(place.lon)}, {zoom:11});
  } catch {
    status('Place search is not responding. Click the map to drop your pin instead.', 'error');
  } finally {
    els.find.disabled = false;
  }
}

const radiusKm = () => Number(els.radius.value) * KM_PER_MILE;

async function findPlaces() {
  if (!origin) return;
  const current = cache();
  // Reuse the last fetch when it already covers the whole circle around the pin.
  if (current.center && haversineKm(origin, current.center) + radiusKm() <= FETCH_KM) {
    draw(false);
    return;
  }
  request?.abort();
  const controller = request = new AbortController();
  const center = {...origin};
  const type = category;
  const kindNow = CATEGORIES[type];
  let full = false;
  let shownHere = false;
  const apply = (list, source) => {
    if (controller.signal.aborted) return;
    caches.set(type, {pool:list, center, source});
    if (type !== category) return;
    draw(!shownHere);
    shownHere = true;
  };
  searching = true;
  status(`Searching for ${kindNow.noun[1]} near you…`);
  // Quick list from name searches, usually in a second or two.
  const quick = (async () => {
    const found = [];
    for (const q of kindNow.searches) {
      const list = await nominatim({q, limit:'40', bounded:'1', viewbox:viewbox(center, FETCH_KM)}, controller.signal);
      found.push(...parseNominatim(list, type).filter(item => !found.some(other => other.id === item.id)));
      if (!full && found.length) apply([...found], 'quick');
    }
  })();
  // Fuller list from Overpass. Replaces the quick list when it arrives.
  const complete = overpass(overpassQuery(center, FETCH_KM, type), controller.signal).then(json => {
    full = true;
    const found = parseOverpass(json, type);
    if (found.length || !shownHere) apply(found, 'full');
  });
  const [quickResult, fullResult] = await Promise.allSettled([quick, complete]);
  if (controller.signal.aborted) return;
  searching = false;
  if (quickResult.status === 'rejected' && fullResult.status === 'rejected') {
    status('The search is not answering right now.', 'error', retryButton());
    return;
  }
  if (!shownHere) apply([], fullResult.status === 'fulfilled' ? 'full' : 'quick');
  else if (type === category) render();
}

function draw(fit) {
  for (const marker of markers.values()) marker.remove();
  markers = new Map();
  const visible = withinRadius(cache().pool, origin, radiusKm());
  for (const item of visible) {
    const marker = L.marker(item, {icon:icon('map-pin-facility'), title:item.name, alt:item.name}).addTo(map);
    marker.bindPopup(() => popup(item.id));
    markers.set(item.id, marker);
  }
  if (!visible.some(item => item.id === selectedId)) selectedId = null;
  const points = [origin, ...visible].map(point => [point.lat, point.lng]);
  if (fit !== false && points.length > 1) map.fitBounds(points, {padding:[32, 32], maxZoom:13});
  render();
}

function popup(id) {
  const row = ranked().find(entry => entry.id === id);
  if (!row) return '';
  return node('div', {className:'map-popup'},
    node('strong', {textContent:row.name}),
    row.address ? node('span', {textContent:row.address}) : null,
    node('span', {textContent:`${formatMiles(row.distanceKm)} away · ${Number.isInteger(row.quoteCents) ? formatCents(row.quoteCents) + ' quoted' : 'No price yet'}`}));
}

const ranked = () => rankFacilities(
  withinRadius(cache().pool, origin, radiusKm()).map(item => ({...item, quoteCents:quotes.get(item.id) ?? null})),
  origin, Number(els.weight.value) / 100);

function render() {
  if (!origin || !map) return;
  const rows = ranked();
  const quoted = rows.filter(row => row.score !== null).length;
  const radius = els.radius.selectedOptions[0].textContent;
  const [one, many] = kind().noun;
  const more = searching ? ' Checking for more…' : cache().source === 'quick' ? ' Found by name, so some may be missing.' : '';
  if (!rows.length) {
    status(searching ? `Searching for ${many} near you…` : `No ${many} found within ${radius}. Try a wider search.`);
  } else {
    status(`${rows.length} ${rows.length === 1 ? one : many} within ${radius}. ` +
      (quoted ? `${quoted} with your prices, ranked by distance and price.` : 'Nearest first. Add prices to rank by cost too.') + more);
  }
  rows.forEach((row, index) => {
    const type = row.id === selectedId ? 'map-pin-selected' : index === 0 ? 'map-pin-top' : 'map-pin-facility';
    markers.get(row.id)?.setIcon(icon(type)).setZIndexOffset(index === 0 || row.id === selectedId ? 500 : 0);
  });
  els.top.replaceChildren(...rows.slice(0, 3).map((row, index) => card(row, index)));
  els.count.textContent = rows.length;
  els.all.hidden = !rows.length;
  els.hint.textContent = `Enter the price you were quoted (${kind().priceLabel.toLowerCase()}). The ranking updates when you leave the box.`;
  els.list.replaceChildren(...rows.map(priceRow));
  renderSelected(rows);
}

function card(row, index) {
  const hasQuote = row.score !== null;
  const label = index === 0 ? (hasQuote ? 'Best balance' : 'Nearest') : `Option ${index + 1}`;
  const select = node('button', {type:'button', className:'button button-sm' + (row.id === selectedId ? '' : ' secondary'),
    textContent:row.id === selectedId ? 'Selected' : 'Select'});
  select.setAttribute('aria-pressed', String(row.id === selectedId));
  select.addEventListener('click', () => {
    selectedId = row.id;
    render();
    els.selected.focus();
  });
  // Opens the place in the visitor's map app: a chooser on Android, Apple Maps on Apple devices, Google Maps elsewhere.
  const show = mapAppLink(mapAppUrl(row, navigator.userAgent), 'Open in Maps', 'text-link body-5');
  show.setAttribute('aria-label', `Open ${row.name} in a map app`);
  return node('li', {className:'map-card' + (index === 0 ? ' is-top' : '')},
    node('p', {className:'caption-3 map-card-label', textContent:label}),
    node('p', {className:'title-3', textContent:row.name}),
    row.address ? node('p', {className:'caption-2 muted', textContent:row.address}) : null,
    node('dl', {className:'map-card-facts'},
      node('div', {}, node('dt', {className:'caption-2 muted', textContent:'Distance'}), node('dd', {className:'body-4', textContent:formatMiles(row.distanceKm)})),
      node('div', {}, node('dt', {className:'caption-2 muted', textContent:'Price'}), node('dd', {className:'body-4', textContent:hasQuote ? formatCents(row.quoteCents) : 'Add later'}))),
    node('div', {className:'map-card-actions'}, select, show));
}

function mapAppLink(href, text, className = '') {
  const link = node('a', {href, textContent:text, className});
  // geo: links hand off to an installed app; web map links open in a new tab so the planner stays open.
  if (href.startsWith('https:')) Object.assign(link, {target:'_blank', rel:'noopener'});
  return link;
}

function priceRow(row) {
  const id = 'quote-' + row.id.replace(/\W/g, '-');
  const input = node('input', {id, type:'text', inputMode:'decimal', autocomplete:'off', placeholder:'$0',
    value:Number.isInteger(row.quoteCents) ? (row.quoteCents / 100).toFixed(2) : ''});
  input.addEventListener('change', () => {
    const cents = parseQuoteCents(input.value);
    const invalid = input.value.trim() !== '' && cents === null;
    input.setAttribute('aria-invalid', String(invalid));
    if (invalid) return;
    if (cents === null) quotes.delete(row.id);
    else quotes.set(row.id, cents);
    render();
    document.getElementById(id)?.focus();
  });
  return node('li', {},
    node('label', {htmlFor:id},
      node('span', {className:'body-5', textContent:row.name}),
      node('span', {className:'caption-2 muted', textContent:formatMiles(row.distanceKm) + (row.address ? ' · ' + row.address : '')})),
    input);
}

function renderSelected(rows) {
  const row = rows.find(item => item.id === selectedId);
  els.selected.hidden = !row;
  if (!row) return;
  const links = mapAppLinks(row);
  const osm = node('a', {href:`https://www.openstreetmap.org/${row.id}`, textContent:'OpenStreetMap', rel:'noopener'});
  const google = mapAppLink(links.google, 'Google Maps');
  const apple = mapAppLink(links.apple, 'Apple Maps');
  const site = row.website ? node('a', {href:row.website, textContent:'Website', rel:'nofollow noopener'}) : null;
  const advice = {
    storage:'Ask for the move-in total including fees, insurance and the rate after any promotion.',
    truck:'Ask for the full price for your finish date: day rate, mileage, fuel, tax and coverage.',
    movers:'Ask for an itemized quote: minimum hours, travel time, stairs and long walks to the unit.',
    donation:'Check what they accept and their drop-off hours before you load anything.'
  }[category];
  els.selected.replaceChildren(
    node('p', {className:'caption-3', textContent:'Selected'}),
    node('p', {className:'title-2', textContent:row.name}),
    node('p', {className:'caption-2 muted', textContent:[formatMiles(row.distanceKm) + ' away', row.address].filter(Boolean).join(' · ')}),
    node('p', {className:'body-6', textContent:advice}),
    node('p', {className:'map-links body-5'}, node('span', {className:'muted', textContent:'Open in'}), google, apple, osm, site));
}

function setCategory(next, {byVisitor}) {
  if (!CATEGORIES[next] || (next === category && !byVisitor)) return;
  if (!byVisitor && chosenByVisitor) return;
  if (byVisitor) chosenByVisitor = true;
  category = next;
  selectedId = null;
  for (const chip of els.chips) chip.setAttribute('aria-pressed', String(chip.dataset.category === next));
  if (map && origin) findPlaces();
}

if (root) {
  els.load.addEventListener('click', () => start().catch(() => status('The map could not load. Check your connection and try again.', 'error')));
  els.find.addEventListener('click', locate);
  // Enter in the place box finds the place instead of submitting the calculator.
  els.query.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    locate();
  });
  // Updating the dashboard with a new place also looks it up.
  document.getElementById('plan-form').addEventListener('submit', () => {
    const text = els.query.value.trim();
    if (text && text !== lastPlace) locate();
  });
  for (const chip of els.chips) chip.addEventListener('click', () => setCategory(chip.dataset.category, {byVisitor:true}));
  addEventListener('cup:category', event => setCategory(event.detail.category, {byVisitor:!event.detail.auto}));
  els.radius.addEventListener('change', () => origin && findPlaces());
  els.weight.addEventListener('input', () => origin && render());
  root.hidden = false;
  document.getElementById('storage-map-fallback')?.remove();
  start().catch(() => status('The map could not load. Check your connection and try again.', 'error'));
}
