// Feed classification for the status poller (server/status.js).
// Run: node --test test/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, classifyFeed } from '../server/status.js';

const hoursAgo = (h) => new Date(Date.now() - h * 3600 * 1000).toISOString();
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// One Atom entry. `content` is HTML (escaped into the feed like real feeds do).
const entry = ({ title, content, updated = hoursAgo(1) }) => `
  <entry>
    <title>${esc(title)}</title>
    <updated>${updated}</updated>
    <content type="html">${esc(content)}</content>
  </entry>`;
const feed = (...entries) => `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">${entries.join('')}</feed>`;
const classify = (...entries) => classifyFeed(parseFeed(feed(...entries)), '').state;

// ── Statuspage format: the latest update label is the first <strong> ──────
test('Statuspage: an active incident reads degraded', () => {
  assert.equal(classify(entry({
    title: 'Delayed Metrics',
    content: '<p><strong>Investigating</strong> - We are investigating delayed metrics.</p>',
  })), 'degraded');
});

test('Statuspage: a resolved incident reads operational', () => {
  assert.equal(classify(entry({
    title: 'Delayed Metrics',
    content: '<p><strong>Resolved</strong> - This incident has been resolved.</p><p><strong>Investigating</strong> - ...</p>',
  })), 'operational');
});

test('Statuspage: a major outage reads down', () => {
  assert.equal(classify(entry({
    title: 'API unavailable',
    content: '<p><strong>Identified</strong> - The API is down for all customers.</p>',
  })), 'down');
});

test('entries older than the 3-day window are ignored', () => {
  assert.equal(classify(entry({
    title: 'Old incident',
    content: '<p><strong>Investigating</strong> - ...</p>',
    updated: hoursAgo(24 * 5),
  })), 'operational');
});

test('in-progress maintenance named in the title is ignored (Twilio)', () => {
  assert.equal(classify(entry({
    title: 'Malaysia SMS Carrier Maintenance - Celcom',
    content: '<p><strong>In progress</strong> - Scheduled maintenance is currently in progress.</p>',
  })), 'operational');
});

// ── DevHelm format: "Title — <Status> (<impact> impact)", no <strong> ──────
test('DevHelm: a resolved incident reads operational', () => {
  assert.equal(classify(entry({
    title: 'Koala IU Ordering Issue',
    content: 'Koala IU Ordering Issue — Resolved (none impact)',
  })), 'operational');
});

test('DevHelm: a resolved minor-impact incident reads operational', () => {
  assert.equal(classify(entry({
    title: 'Online Ordering delays',
    content: 'Online Ordering delays — Resolved (minor impact)',
  })), 'operational');
});

test('DevHelm: a no-impact notice is not an incident', () => {
  assert.equal(classify(entry({
    title: "Chowly's status page has moved",
    content: "Chowly's status page has moved — Update (none impact)",
  })), 'operational');
});

test('DevHelm: an active minor or major incident reads degraded', () => {
  assert.equal(classify(entry({
    title: 'Online Ordering delays',
    content: 'Online Ordering delays — Investigating (minor impact)',
  })), 'degraded');
  assert.equal(classify(entry({
    title: 'Toast orders failing',
    content: 'Toast orders failing — Identified (major impact)',
  })), 'degraded');
});

test('DevHelm: an active critical incident reads down', () => {
  assert.equal(classify(entry({
    title: 'Ordering unavailable',
    content: 'Ordering unavailable — Investigating (critical impact)',
  })), 'down');
});

test('the newest active entry wins over an older resolved one', () => {
  assert.equal(classify(
    entry({ title: 'New issue', content: 'New issue — Investigating (minor impact)', updated: hoursAgo(1) }),
    entry({ title: 'Old issue', content: 'Old issue — Resolved (major impact)', updated: hoursAgo(10) }),
  ), 'degraded');
});
