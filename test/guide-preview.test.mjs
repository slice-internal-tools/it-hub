/**
 * The one-line guide preview under a guide in the Ask box's suggestions
 * (server/guide-preview.js).
 *
 *   node --test test/*.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { guidePreview } from '../server/guide-preview.js';

test('a step-by-step guide previews its first step, without markup', () => {
  const body = '# Wi-Fi isn\'t working\n\nQuick triage that solves about 80% of issues.\n\n## Step 1: Toggle **Wi-Fi** off and on\n\nClick the icon.\n\n## Step 2: Forget the network';
  assert.equal(guidePreview(body, "Wi-Fi isn't working"), 'Step 1: Toggle Wi-Fi off and on');
});

test('a guide without steps previews its opening paragraph, not its title', () => {
  const body = '# Connect to GlobalProtect VPN\n\nSlice uses **Palo Alto GlobalProtect** for VPN. The portal is [vpn.slice.systems](https://vpn.slice.systems).';
  assert.equal(guidePreview(body, 'Connect to GlobalProtect VPN'), 'Slice uses Palo Alto GlobalProtect for VPN. The portal is vpn.slice.systems.');
});

test('a long first step is cut on a word boundary', () => {
  const p = guidePreview('## Step 1: ' + 'restart the laptop '.repeat(20), 'x', 40);
  assert.ok(p.length <= 'Step 1: '.length + 40, p);
  assert.ok(p.endsWith('…'), p);
  assert.ok(!/\s…$/.test(p), p);
});

test('nothing indexed yet → empty preview', () => {
  assert.equal(guidePreview('', 'Anything'), '');
  assert.equal(guidePreview(undefined, 'Anything'), '');
});
