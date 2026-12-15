// Distance, quote parsing and ranking for the storage map. No DOM, so the tests can import it.
// Quotes and locations stay in the browser.

const EARTH_KM = 6371.0088;
export const KM_PER_MILE = 1.609344;

export function haversineKm(a, b) {
  const rad = degrees => degrees * Math.PI / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

// "$1,234.50", "95" and "0" become integer cents. Blank or unreadable text is null (no quote).
export function parseQuoteCents(text) {
  const clean = String(text ?? '').trim().replace(/^\$\s*/, '').replace(/,(?=\d{3}(\D|$))/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [dollars, cents = ''] = clean.split('.');
  return Number(dollars) * 100 + Number(cents.padEnd(2, '0'));
}

export function formatCents(cents) {
  return (cents / 100).toLocaleString('en-US', {style:'currency', currency:'USD', minimumFractionDigits:cents % 100 ? 2 : 0});
}

export function formatMiles(km) {
  const miles = km / KM_PER_MILE;
  return (miles < 10 ? miles.toFixed(1) : Math.round(miles).toString()) + ' mi';
}

// Rank facilities from the chosen point.
// distanceWeight runs from 0 (price only) to 1 (distance only). Distance and price are each
// divided by the largest value among quoted facilities, so miles and dollars are comparable.
// Facilities without a quote follow the quoted ones, nearest first.
export function rankFacilities(facilities, origin, distanceWeight = 0.5) {
  const weight = Math.min(1, Math.max(0, Number(distanceWeight) || 0));
  const rows = facilities.map(facility => ({...facility, distanceKm:haversineKm(origin, facility)}));
  const quoted = rows.filter(row => Number.isInteger(row.quoteCents));
  const maxKm = Math.max(0, ...quoted.map(row => row.distanceKm));
  const maxCents = Math.max(0, ...quoted.map(row => row.quoteCents));
  for (const row of quoted) {
    row.score = weight * (maxKm ? row.distanceKm / maxKm : 0) + (1 - weight) * (maxCents ? row.quoteCents / maxCents : 0);
  }
  const byDistance = (a, b) => a.distanceKm - b.distanceKm || a.name.localeCompare(b.name);
  quoted.sort((a, b) => a.score - b.score || byDistance(a, b));
  const unquoted = rows.filter(row => !Number.isInteger(row.quoteCents)).map(row => ({...row, score:null})).sort(byDistance);
  return [...quoted, ...unquoted];
}

// What the map can look for. Each type has OpenStreetMap tags for the full lookup, name searches
// for quick results, and a name check that keeps look-alikes out. Prices are added by the visitor.
export const CATEGORIES = {
  storage:{label:'Storage', priceLabel:'Monthly quote', noun:['storage facility', 'storage facilities'],
    tags:['["shop"="storage_rental"]', '["amenity"="storage_rental"]'], searches:['storage'],
    keep:/storage|self.?store|mini.?warehouse/i, drop:/water|storm|drain|boat|tank|pond|reservoir|cold/i, typed:['storage_rental']},
  truck:{label:'Truck rental', priceLabel:'Truck quote', noun:['truck rental place', 'truck rental places'],
    tags:['["amenity"="car_rental"]', '["shop"="rental"]', '["name"~"U-Haul|Penske|Budget Truck|Ryder",i]'], searches:['U-Haul', 'truck rental'],
    keep:/u-?haul|penske|budget|ryder|truck|enterprise|van rental/i, drop:/bike|scooter|boat|kayak|tool|party|costume/i, typed:[]},
  movers:{label:'Movers', priceLabel:'Moving quote', noun:['moving company', 'moving companies'],
    tags:['["office"="moving_company"]', '["shop"="removals"]', '["craft"="removal"]', '["name"~"movers|moving co",i]'], searches:['movers'],
    keep:/mov(er|ing)|removal|haul/i, drop:/u-?haul|storage|truck rental/i, typed:['moving_company']},
  donation:{label:'Donate or drop off', priceLabel:'Fee, often $0', noun:['donation or drop-off site', 'donation or drop-off sites'],
    tags:['["shop"="charity"]', '["amenity"="recycling"]["recycling_type"="centre"]', '["amenity"="waste_transfer_station"]'], searches:['Goodwill', 'donation'],
    keep:/goodwill|salvation army|habitat|restore|donat|thrift|charity|recycl|transfer station|drop.?off/i, drop:/^$/, typed:['charity', 'waste_transfer_station']}
};
const categoryOf = id => CATEGORIES[id] ?? CATEGORIES.storage;

// Overpass QL for one category within radiusKm of a point.
export function overpassQuery({lat, lng}, radiusKm, category = 'storage') {
  const around = `around:${Math.round(radiusKm * 1000)},${lat.toFixed(5)},${lng.toFixed(5)}`;
  return `[out:json][timeout:10];(${categoryOf(category).tags.map(tag => `nwr${tag}(${around});`).join('')});out center tags 300;`;
}

// Box around a point for a Nominatim search: west,north,east,south.
export function viewbox({lat, lng}, radiusKm) {
  const dLat = radiusKm / 111.32;
  const dLng = radiusKm / (111.32 * Math.max(0.2, Math.cos(lat * Math.PI / 180)));
  return [lng - dLng, lat + dLat, lng + dLng, lat - dLat].map(value => value.toFixed(4)).join(',');
}

// Quick results from Nominatim name searches. Keeps places tagged as the category, or named like it,
// and drops look-alikes such as water storage.
export function parseNominatim(list, category = 'storage') {
  const kind = categoryOf(category);
  const seen = new Set();
  const out = [];
  for (const place of Array.isArray(list) ? list : []) {
    const name = String(place.name ?? '');
    const tagged = kind.typed.includes(place.type);
    const named = kind.keep.test(name) && !kind.drop.test(name)
      && ['shop', 'amenity', 'landuse', 'building', 'office', 'craft'].includes(place.category);
    const lat = Number(place.lat);
    const lng = Number(place.lon);
    if (!(tagged || named) || !Number.isFinite(lat) || !Number.isFinite(lng) || !place.osm_type) continue;
    const id = `${place.osm_type}/${place.osm_id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const address = String(place.display_name ?? '').split(', ').slice(1, 4).join(', ');
    out.push({id, name:(name || 'Unnamed ' + kind.noun[0]).slice(0, 120), lat, lng, address:address.slice(0, 160), website:null, quoteCents:null});
  }
  return out;
}

// Facilities within radiusKm of a point.
export function withinRadius(facilities, origin, radiusKm) {
  return facilities.filter(item => haversineKm(origin, item) <= radiusKm);
}

// Turn an Overpass response into plain facility records. Tag values are untrusted text.
export function parseOverpass(json, category = 'storage') {
  const kind = categoryOf(category);
  const seen = new Set();
  const list = [];
  for (const element of json?.elements ?? []) {
    const lat = element.lat ?? element.center?.lat;
    const lng = element.lon ?? element.center?.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const id = `${element.type}/${element.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const tags = element.tags ?? {};
    const label = tags.name || tags.brand || '';
    // Broad tags such as car rental need the name check; specific ones do not.
    const specific = kind.typed.some(type => Object.values(tags).includes(type));
    if (!specific && (!kind.keep.test(label) || kind.drop.test(label))) continue;
    const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
    const address = [street, tags['addr:city'], tags['addr:state']].filter(Boolean).join(', ');
    list.push({id, name:(label || 'Unnamed ' + kind.noun[0]).slice(0, 120), lat, lng,
      address:address.slice(0, 160), website:/^https:\/\//.test(tags.website ?? '') ? tags.website : null, quoteCents:null});
  }
  return list;
}

// Links that open a place in a map app. Only the place's own name and position are sent, never the visitor's pin.
// Android's geo: link lets the visitor pick any installed map app; Apple devices open Apple Maps; others open Google Maps.
export function mapAppLinks({lat, lng, name}) {
  const ll = `${lat},${lng}`;
  return {
    google:`https://www.google.com/maps/search/?api=1&query=${ll}`,
    apple:`https://maps.apple.com/?ll=${ll}&q=${encodeURIComponent(name || 'Place')}`,
    geo:`geo:${ll}?q=${ll}(${encodeURIComponent(name || 'Place')})`
  };
}

export function mapAppUrl(place, userAgent = '') {
  const links = mapAppLinks(place);
  if (/Android/i.test(userAgent)) return links.geo;
  if (/iPhone|iPad|iPod|Macintosh/i.test(userAgent)) return links.apple;
  return links.google;
}
