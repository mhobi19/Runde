'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Logic = require('../logic.js');
const Views = require('../views.js');

function d(id, day, uid, iso, extra) {
  return Object.assign({ id: id, user_id: uid, category: 'bier', name: 'Pils', volume_ml: 500, abv: 4.9, points: 1, party_day: day,
    photo_path: 'g1/' + uid + '/' + id + '.jpg', created_at: iso, profiles: { display_name: uid === 'u1' ? 'Max' : 'Lena' }, drink_flags: [] }, extra || {});
}
const drinks = [
  d('a', '2026-11-27', 'u2', '2026-11-27T21:00:00Z'),
  d('b', '2026-11-27', 'u1', '2026-11-27T19:00:00Z'),
  d('c', '2026-11-26', 'u1', '2026-11-26T20:00:00Z'),
  d('x', '2026-11-26', 'u2', '2026-11-26T22:00:00Z', { drink_flags: [{ user_id: 'u1' }, { user_id: 'u3' }] }),
  d('n', '2026-11-25', 'u1', '2026-11-25T20:00:00Z', { photo_path: null })
];

test('galleryDays: neueste zuerst, zählt nur sichtbare Fotos', () => {
  const days = Logic.galleryDays(drinks, 3);
  assert.deepStrictEqual(days, [{ day: '2026-11-27', count: 2 }, { day: '2026-11-26', count: 1 }]);
});

test('galleryDays: angezweifelte Getränke (zählen nicht) fehlen, bei 2 Personen reicht eine Meldung', () => {
  const two = [d('p', '2026-11-27', 'u2', '2026-11-27T20:00:00Z', { drink_flags: [{ user_id: 'u1' }] })];
  assert.deepStrictEqual(Logic.galleryDays(two, 2), []);
  assert.strictEqual(Logic.galleryDays(two, 3).length, 1);
  assert.deepStrictEqual(Logic.galleryDays([], 3), []);
  assert.deepStrictEqual(Logic.galleryDays(undefined, 3), []);
});

test('galleryPick: gewählter Abend, sonst der neueste, sonst null', () => {
  const days = Logic.galleryDays(drinks, 3);
  assert.strictEqual(Logic.galleryPick(days, '2026-11-26'), '2026-11-26');
  assert.strictEqual(Logic.galleryPick(days, '2000-01-01'), '2026-11-27');
  assert.strictEqual(Logic.galleryPick(days, null), '2026-11-27');
  assert.strictEqual(Logic.galleryPick([], 'x'), null);
});

test('galleryItems: ein Abend, in zeitlicher Reihenfolge', () => {
  const items = Logic.galleryItems(drinks, '2026-11-27', 3);
  assert.deepStrictEqual(items.map(x => x.id), ['b', 'a']);
  assert.deepStrictEqual(Logic.galleryItems(drinks, '2026-11-26', 3).map(x => x.id), ['c']);
  assert.deepStrictEqual(Logic.galleryItems(drinks, '2030-01-01', 3), []);
});

test('dayLabelShort und clock', () => {
  assert.strictEqual(Logic.dayLabelShort('2026-11-27', '2026-11-27'), 'Heute');
  assert.strictEqual(Logic.dayLabelShort('2026-11-26', '2026-11-27'), 'Gestern');
  assert.strictEqual(Logic.dayLabelShort('2026-11-22', '2026-11-27'), 'So 22.11.');
  assert.strictEqual(Logic.dayLabelShort('2026-11-25', '2026-11-27'), 'Mi 25.11.');
  assert.strictEqual(Logic.clock(new Date(2026, 10, 27, 21, 5).toISOString()), '21:05');
});

const members = [{ user_id: 'u1' }, { user_id: 'u2' }, { user_id: 'u3' }];
function gstate(extra) {
  return Object.assign({ feedMode: 'gallery', uid: 'u1', members: members, now: new Date('2026-11-27T12:00:00Z'), galDrinks: drinks, galDay: null, drinks: [], pending: [] }, extra || {});
}

test('Galerie-Ansicht: Umschalter, Tageschips, Kacheln, Zusammenfassung', () => {
  const html = Views.feedView(gstate());
  assert.ok(html.indexOf('data-action="feedmode"') !== -1);
  assert.strictEqual((html.match(/data-action="gal-day"/g) || []).length, 2);
  assert.strictEqual((html.match(/data-action="gal-open"/g) || []).length, 2);
  assert.ok(html.indexOf('2 Fotos von 2 Personen') !== -1);
  assert.ok(html.indexOf('<b>Heute</b>') !== -1);
  assert.ok(html.indexOf('g1/u2/x.jpg') === -1, 'angezweifeltes Foto darf nicht erscheinen');
});

test('Galerie-Ansicht: anderer Abend, große Kachel nur bei mehr als 3 Fotos', () => {
  const html = Views.feedView(gstate({ galDay: '2026-11-26' }));
  assert.ok(html.indexOf('1 Foto von 1 Person') !== -1);
  assert.strictEqual(html.indexOf('gal-tile big'), -1);
  const many = [];
  for (let i = 0; i < 5; i++) many.push(d('m' + i, '2026-11-27', 'u1', '2026-11-27T1' + i + ':00:00Z'));
  const h2 = Views.feedView(gstate({ galDrinks: many }));
  assert.strictEqual((h2.match(/gal-tile big/g) || []).length, 1);
});

test('Galerie-Ansicht: Lade-, Fehler-, Offline- und Leerzustand', () => {
  assert.ok(Views.feedView(gstate({ galDrinks: null })).indexOf('Lade Galerie') !== -1);
  const err = Views.feedView(gstate({ galError: 'Keine Verbindung.' }));
  assert.ok(err.indexOf('Keine Verbindung.') !== -1 && err.indexOf('data-action="reload-gallery"') !== -1);
  assert.ok(Views.feedView(gstate({ offline: true })).indexOf('braucht Netz') !== -1);
  assert.ok(Views.feedView(gstate({ galDrinks: [] })).indexOf('Noch keine Fotos') !== -1);
});

test('Galerie-Ansicht: Namen und Fehlertexte werden maskiert', () => {
  const evil = [d('e', '2026-11-27', 'u1', '2026-11-27T20:00:00Z', { profiles: { display_name: '"><img src=x onerror=alert(1)>' } })];
  const html = Views.feedView(gstate({ galDrinks: evil }));
  assert.strictEqual(html.indexOf('<img src=x'), -1);
  const err = Views.feedView(gstate({ galError: '<script>x</script>' }));
  assert.strictEqual(err.indexOf('<script>x'), -1);
});

test('Verlauf: Umschalter vorhanden, Verlauf und Leerzustand wie vorher', () => {
  const feed = Views.feedView({ feedMode: 'feed', uid: 'u1', members: members, now: new Date('2026-11-27T12:00:00Z'), pending: [],
    drinks: [Object.assign(d('z', '2026-11-27', 'u2', '2026-11-27T20:00:00Z'), { alcohol_g: 19.3, points_raw: 1, lat: null })], group: { id: 'g1' } });
  assert.ok(feed.indexOf('data-mode="gallery"') !== -1 && feed.indexOf('data-action="zoom"') !== -1 && feed.indexOf('class="dh"') !== -1);
  const empty = Views.feedView({ uid: 'u1', members: members, drinks: [], pending: [], group: { id: 'g1' } });
  assert.ok(empty.indexOf('Noch keine Getränke') !== -1 && empty.indexOf('data-action="feedmode"') !== -1);
});
