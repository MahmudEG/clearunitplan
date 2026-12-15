import {test} from 'node:test';
import assert from 'node:assert/strict';
import {haversineKm, parseQuoteCents, formatCents, formatMiles, rankFacilities, overpassQuery, parseOverpass, mapAppLinks, mapAppUrl} from '../site/service-map.js';

const austin = {lat:30.2672, lng:-97.7431};
const dallas = {lat:32.7767, lng:-96.797};

test('distance matches known city pairs', () => {
  assert.equal(haversineKm(austin, austin), 0);
  assert.ok(Math.abs(haversineKm(austin, dallas) - 293) < 3);
  assert.ok(Math.abs(haversineKm({lat:40.7128, lng:-74.006}, {lat:34.0522, lng:-118.2437}) - 3936) < 10);
  assert.equal(formatMiles(haversineKm(austin, dallas)), '182 mi');
  assert.equal(formatMiles(1.609344 * 2.5), '2.5 mi');
});

test('quotes become integer cents, including zero', () => {
  assert.equal(parseQuoteCents('$1,234.50'), 123450);
  assert.equal(parseQuoteCents('95'), 9500);
  assert.equal(parseQuoteCents('0'), 0);
  assert.equal(parseQuoteCents('0.1'), 10);
  assert.equal(parseQuoteCents('19.99'), 1999);
  for (const bad of ['', '  ', 'abc', '-5', '1.234', '12,34', null]) assert.equal(parseQuoteCents(bad), null, String(bad));
  assert.equal(formatCents(9500), '$95');
  assert.equal(formatCents(1999), '$19.99');
});

const near = (name, km, quoteCents) => ({id:name, name, lat:austin.lat + km / 111.2, lng:austin.lng, quoteCents});

test('ranking balances distance and price and respects the weight extremes', () => {
  const list = [near('Far cheap', 10, 5000), near('Near pricey', 1, 15000), near('Middle', 4, 8000)];
  assert.deepEqual(rankFacilities(list, austin, 1).map(row => row.name), ['Near pricey', 'Middle', 'Far cheap']);
  assert.deepEqual(rankFacilities(list, austin, 0).map(row => row.name), ['Far cheap', 'Middle', 'Near pricey']);
  // Balanced: Middle .20 + .27 = .47, Near pricey .05 + .50 = .55, Far cheap .50 + .17 = .67.
  const balanced = rankFacilities(list, austin, 0.5);
  assert.deepEqual(balanced.map(row => row.name), ['Middle', 'Near pricey', 'Far cheap']);
  assert.ok(Math.abs(balanced[0].score - 0.4667) < 0.001);
  // Price-leaning: Far cheap .20 + .27 = .47 now beats Middle .08 + .43 = .51.
  assert.deepEqual(rankFacilities(list, austin, 0.2).map(row => row.name), ['Far cheap', 'Middle', 'Near pricey']);
});

test('facilities without a quote follow quoted ones, nearest first, and a $0 quote counts', () => {
  const list = [near('No quote near', 0.5, null), near('Free far', 8, 0), near('No quote far', 3, null), near('Paid', 2, 8000)];
  const rows = rankFacilities(list, austin, 0.5);
  assert.deepEqual(rows.map(row => row.name), ['Free far', 'Paid', 'No quote near', 'No quote far']);
  assert.equal(rows[2].score, null);
  assert.deepEqual(rankFacilities([near('B', 1, null), near('A', 1, null)], austin).map(row => row.name), ['A', 'B']);
  assert.deepEqual(rankFacilities([], austin), []);
});

test('Overpass query and response handling', () => {
  const query = overpassQuery(austin, 16.09344);
  assert.match(query, /\["shop"="storage_rental"\]\(around:16093,30\.26720,-97\.74310\)/);
  const facilities = parseOverpass({elements:[
    {type:'node', id:1, lat:30.3, lon:-97.7, tags:{shop:'storage_rental', name:'Unit <One>', 'addr:housenumber':'12', 'addr:street':'Main St', 'addr:city':'Austin', 'addr:state':'TX', website:'https://example.com'}},
    {type:'way', id:2, center:{lat:30.31, lon:-97.71}, tags:{shop:'storage_rental', brand:'Brand Storage', website:'javascript:alert(1)'}},
    {type:'node', id:1, lat:30.3, lon:-97.7, tags:{}},
    {type:'relation', id:3, tags:{name:'No position'}}
  ]});
  assert.deepEqual(facilities.map(item => [item.id, item.name, item.address, item.website]), [
    ['node/1', 'Unit <One>', '12 Main St, Austin, TX', 'https://example.com'],
    ['way/2', 'Brand Storage', '', null]
  ]);
  assert.deepEqual(parseOverpass(null), []);
});

test('quick name-search results keep storage places and drop look-alikes', async () => {
  const {parseNominatim, viewbox, withinRadius} = await import('../site/service-map.js');
  const list = parseNominatim([
    {osm_type:'node', osm_id:1, lat:'30.3', lon:'-97.7', category:'shop', type:'storage_rental', name:'', display_name:'x, 1 Main St, Austin, TX'},
    {osm_type:'way', osm_id:2, lat:'30.31', lon:'-97.71', category:'landuse', type:'commercial', name:'Devon Self Storage', display_name:'Devon Self Storage, Burnet Rd, Austin'},
    {osm_type:'way', osm_id:3, lat:'30.32', lon:'-97.72', category:'water', type:'reservoir', name:'Water storage pond'},
    {osm_type:'way', osm_id:4, lat:'30.32', lon:'-97.72', category:'landuse', type:'industrial', name:'Storm Drain Storage Area'},
    {osm_type:'way', osm_id:2, lat:'30.31', lon:'-97.71', category:'landuse', type:'commercial', name:'Devon Self Storage'}
  ]);
  assert.deepEqual(list.map(item => [item.id, item.name]), [['node/1', 'Unnamed storage facility'], ['way/2', 'Devon Self Storage']]);
  assert.deepEqual(parseNominatim(null), []);
  const [west, north, east, south] = viewbox(austin, 40).split(',').map(Number);
  assert.ok(west < austin.lng && east > austin.lng && south < austin.lat && north > austin.lat);
  assert.ok(Math.abs((north - south) * 111.32 - 80) < 0.1);
  const points = [near('In', 5, null), near('Out', 20, null)];
  assert.deepEqual(withinRadius(points, austin, 10).map(item => item.name), ['In']);
});

test('each service type has its own lookup and keeps look-alikes out', async () => {
  const {CATEGORIES, overpassQuery, parseOverpass, parseNominatim} = await import('../site/service-map.js');
  assert.deepEqual(Object.keys(CATEGORIES), ['storage', 'truck', 'movers', 'donation']);
  assert.ok(overpassQuery(austin, 10, 'movers').includes('nwr["office"="moving_company"](around:10000,'));
  const trucks = parseOverpass({elements:[
    {type:'node', id:1, lat:30.3, lon:-97.7, tags:{amenity:'car_rental', name:'Hertz'}},
    {type:'node', id:2, lat:30.3, lon:-97.7, tags:{amenity:'car_rental', name:'Penske Truck Rental'}},
    {type:'node', id:3, lat:30.3, lon:-97.7, tags:{shop:'rental', name:'Bike Rental'}}
  ]}, 'truck');
  assert.deepEqual(trucks.map(item => item.name), ['Penske Truck Rental']);
  const donation = parseNominatim([
    {osm_type:'node', osm_id:9, lat:'30.3', lon:'-97.7', category:'shop', type:'charity', name:'Goodwill'},
    {osm_type:'way', osm_id:8, lat:'30.3', lon:'-97.7', category:'highway', type:'service', name:'Donation Drop-off'}
  ], 'donation');
  assert.deepEqual(donation.map(item => item.name), ['Goodwill']);
});

test('map app links open the place in the visitor map app', () => {
  const place = {lat:30.2672, lng:-97.7431, name:'Lake & Co Storage'};
  const links = mapAppLinks(place);
  assert.equal(links.google, 'https://www.google.com/maps/search/?api=1&query=30.2672,-97.7431');
  assert.equal(links.apple, 'https://maps.apple.com/?ll=30.2672,-97.7431&q=Lake%20%26%20Co%20Storage');
  assert.equal(links.geo, 'geo:30.2672,-97.7431?q=30.2672,-97.7431(Lake%20%26%20Co%20Storage)');
  assert.equal(mapAppUrl(place, 'Mozilla/5.0 (Linux; Android 14)'), links.geo);
  assert.equal(mapAppUrl(place, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), links.apple);
  assert.equal(mapAppUrl(place, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), links.google);
});
