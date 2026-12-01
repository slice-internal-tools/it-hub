/**
 * Help box routing (src/askRoute.js): what happens when someone presses Enter.
 *
 * Slice Help is used by everyone — sales, phones, the call centre, Finance,
 * HR — so these cases are written the way people actually type, not the way
 * IT would. A clear request for one thing opens its form; anything else
 * (a fault, a how-to, help with something you already have, two apps at
 * once) gets the answer page, never a wrong form.
 *
 *   node --test test/*.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { refineMatch, routeAsk, guessTeam, recipientNameIn, justificationFrom, matchCatalogItem, soleMatch, wantsSomething } from '../src/askRoute.js';

// Shaped like /api/catalog: the local seed items, plus tagged ones like the
// real catalog has (aliases such as "excel" live in tags).
const CATALOG = [
  { id: 501, name: 'Headset', category_name: 'Hardware', request_count: 41 },
  { id: 502, name: '1Password vault access', category_name: 'Access', request_count: 57 },
  { id: 503, name: 'Slack', category_name: 'Communication', request_count: 88 },
  { id: 504, name: 'Figma', category_name: 'Design', request_count: 73 },
  { id: 505, name: 'Zoom', category_name: 'Communication', request_count: 34 },
  { id: 506, name: 'GitHub', category_name: 'Engineering', request_count: 49 },
  { id: 507, name: 'Jira', category_name: 'Engineering', request_count: 26 },
  { id: 508, name: 'Notion', category_name: 'Productivity', request_count: 31 },
  { id: 509, name: 'Google Workspace', category_name: 'Productivity', request_count: 22 },
  { id: 510, name: 'Adobe Creative Cloud', category_name: 'Design', request_count: 18, tags: ['photoshop', 'illustrator', 'premiere'] },
  { id: 520, name: 'Adobe Acrobat Pro', category_name: 'Productivity', request_count: 14, tags: ['pdf'] },
  { id: 521, name: 'Microsoft 365', category_name: 'Productivity', request_count: 20, tags: ['excel', 'word', 'powerpoint'] },
  { id: 511, name: 'Claude', category_name: 'Productivity', request_count: 64 },
  { id: 515, name: 'Privileged access', category_name: 'Engineering', request_count: 9 },
  { id: 514, name: 'Salesforce', category_name: 'Sales', request_count: 15 },
  { id: 513, name: 'Salesforce Sales Cloud — Enterprise Edition (Read-only reporting)', category_name: 'Sales', request_count: 0 },
  { id: 516, name: 'Employment verification letter', category_name: 'HR', request_count: 11 },
  { id: 517, name: 'Corporate card', category_name: 'Finance', request_count: 8 },
  { id: 512, name: 'MacBook Pro 14"', category_name: 'Hardware', request_count: 12 },
  { id: 530, name: 'HiBob', category_name: 'HR', request_count: 9, description: 'Get access to or help with Hi Bob, our HR platform - time off, personal details, documents' },
  { id: 531, name: 'Offboarding', category_name: 'Access', request_count: 5 },
  { id: 532, name: 'Office 365', category_name: 'Productivity', request_count: 4 },
  { id: 540, name: 'NFC Access Card', category_name: 'Security', request_count: 9,
    description: 'Request an NFC access card for building and door access. Lost cards must be reported immediately.' },
];
const catalog = () => CATALOG.map((c) => ({ ...c })); // matchFromText memoises onto items

const opens = (text) => {
  const r = routeAsk(text, catalog());
  return r.kind === 'item' ? r.item.name : null;
};

test('a clear request for one thing opens its form — in everyday words', () => {
  const cases = {
    'I need Figma': 'Figma',
    'can I have zoom please': 'Zoom',
    'please give me slack': 'Slack',
    'zoom pls': 'Zoom',
    'how do I get photoshop': 'Adobe Creative Cloud',
    'i need excel': 'Microsoft 365',
    'order me a headset': 'Headset',
    'Can I get access to Salesforce?': 'Salesforce',
    'I need a new macbook pro for Arben': 'MacBook Pro 14"',
    'I need a corporate card for my business travel': 'Corporate card',
    'I need an employment verification letter for my landlord': 'Employment verification letter',
    'licence for slak': 'Slack', // typo
    'I need Adobe Creative Cloud': 'Adobe Creative Cloud', // "cloud" also hits Sales Cloud — still one app
    'Hi, could I please get access to Notion for the onboarding docs?': 'Notion',
  };
  for (const [text, want] of Object.entries(cases)) assert.equal(opens(text), want, text);
});

test('faults, how-tos and help with something you have get an answer, never a form', () => {
  for (const text of [
    "Zoom won't open",
    'zoom keeps freezing on calls',
    'I need help with Zoom',
    'how do I use Figma',
    'how do I share my screen in zoom',
    'I want to cancel my Zoom',
    'please remove me from the GitHub org',
    'I forgot my 1Password password',
    'my headset is broken',
    'Slack notifications not showing anymore',
    "I can't access figma",
    'I need to update zoom',
    'I have a question about my salesforce licence',
  ]) assert.equal(opens(text), null, text);
});

test('two apps at once, an unclear app, a ticket number or small talk go to the answer page', () => {
  for (const text of [
    'I need github and jira for the new project', // must not open GitHub and drop Jira
    'I need adobe', // Acrobat or Creative Cloud?
    'IT-90012 any update?',
    'what is the wifi password',
    'hello',
    '',
  ]) assert.equal(opens(text), null, text);
  // No catalog loaded yet: never guess.
  assert.equal(routeAsk('I need Figma', []).kind, 'ask');
  assert.equal(routeAsk('I need Figma', null).kind, 'ask');
});

test('the answer page still knows a request when it sees one', () => {
  assert.equal(wantsSomething('I need adobe'), true);
  assert.equal(wantsSomething('I need help with Zoom'), false);
  assert.equal(wantsSomething("Zoom won't open"), false);
  const m = matchCatalogItem(catalog(), 'I need github and jira');
  assert.equal(soleMatch(m), null);
  assert.deepEqual(m.candidates.slice(0, 2).map((c) => c.name).sort(), ['GitHub', 'Jira']);
});

test('custom requests and reports go to the team the words belong to', () => {
  assert.equal(guessTeam('my payslip is missing last month’s overtime'), 'hr');
  assert.equal(guessTeam('how many vacation days do I have left'), 'hr');
  assert.equal(guessTeam('I need an employment letter for the bank'), 'hr');
  assert.equal(guessTeam('my expense report was rejected'), 'finance');
  assert.equal(guessTeam('please raise my card limit'), 'finance');
  assert.equal(guessTeam('who approves this invoice'), 'finance');
  assert.equal(guessTeam("zoom won't open"), 'it');
  assert.equal(guessTeam('Who can help me with HR'), 'hr');
  assert.equal(guessTeam('I need to talk to people ops'), 'hr');
  assert.equal(guessTeam('my battery dies after 2 hr'), 'it');
  assert.equal(guessTeam('2 payslips are missing'), 'hr');
  assert.equal(guessTeam('question for the finance team'), 'finance');
  assert.equal(guessTeam('payroll invoice'), 'it'); // both? don't guess
  assert.equal(guessTeam(''), 'it');
});

test('"…for Arben" names who a request is for; ordinary words do not', () => {
  assert.deepEqual(recipientNameIn('new laptop for Arben'), { first: 'Arben', last: '' });
  assert.deepEqual(recipientNameIn('laptop for Arben Krasniqi'), { first: 'Arben', last: 'Krasniqi' });
  assert.deepEqual(recipientNameIn('github for the new project for Arben'), { first: 'Arben', last: '' });
  for (const text of ['figma for my team', 'zoom for the new starter', 'slack for work', 'headset for me', 'I need slack']) {
    assert.equal(recipientNameIn(text), null, text);
  }
});

test('what someone typed becomes "Why do you need it?" only when it says more than the app name', () => {
  const figma = CATALOG.find((c) => c.name === 'Figma');
  assert.equal(justificationFrom('i need figma to review the new menu designs', figma), 'I need figma to review the new menu designs.');
  assert.equal(justificationFrom('I need figma access', figma), '');
  assert.equal(justificationFrom('figma', figma), '');
  assert.equal(justificationFrom('Figma for the brand refresh!', figma), 'Figma for the brand refresh!');
  const mac = CATALOG.find((c) => c.name.startsWith('MacBook'));
  assert.equal(justificationFrom('I need a macbook pro for Arben', mac, { name: 'Arben Krasniqi' }), '');
  assert.equal(justificationFrom('anything', null), '');
});

test('a near-tie is settled only when one app explains strictly more of what was typed', () => {
  // "pro" alone ties MacBook Pro with Acrobat Pro; "macbook" settles it.
  assert.equal(opens('I need a macbook pro'), 'MacBook Pro 14"');
  // A real tie stays undecided — both names start with "sho".
  const shops = [{ id: 1, name: 'Shopify' }, { id: 2, name: 'Shortcut' }];
  assert.equal(routeAsk('I need sho', shops).kind, 'ask');
  // The runner-up explains a word the leader doesn't: show both.
  assert.equal(opens('I need salesforce reporting'), null);
});

test('several people, emails, "me" and "my team" are all understood', async () => {
  const { recipientsIn } = await import('../src/askRoute.js');
  const r = recipientsIn('I need access to slack for Bojan Kolarovski');
  assert.deepEqual(r.names, [{ first: 'Bojan', last: 'Kolarovski' }]);
  assert.deepEqual(recipientsIn('i need a laptop for liridon selmani asap').names, [{ first: 'liridon', last: 'selmani' }]);
  const many = recipientsIn('figma for Bojan, Arben Krasniqi and elira@slice.com please');
  assert.deepEqual(many.names.map((n) => n.first), ['Bojan', 'Arben']);
  assert.deepEqual(many.emails, ['elira@slice.com']);
  assert.deepEqual(recipientsIn('slack for elira@local').emails, ['elira@local']);
  const meToo = recipientsIn('zoom for me and Arben');
  assert.equal(meToo.me, true);
  assert.deepEqual(meToo.names.map((n) => n.first), ['Arben']);
  for (const text of ['github access for 3 people', 'notion for my team', 'slack for a few new starters', 'jira for 2-3 people']) {
    assert.equal(recipientsIn(text).group, true, text);
  }
  assert.equal(recipientsIn('I need slack').group, false);
  assert.deepEqual(recipientsIn('headset for work so I can take calls').names, []);
});

test('a how-to question is answered, and "time off" names no app', () => {
  // "How to request time off through HiBob" has a guide — it's a question, not a request form.
  assert.equal(opens('How to request time off through HiBob'), null);
  assert.equal(wantsSomething('How to request time off through HiBob'), false);
  assert.equal(wantsSomething('how do I submit an expense report'), false);
  assert.equal(opens('how do I get photoshop'), 'Adobe Creative Cloud'); // still asking FOR the app
  // "off" is only the start of "Offboarding" / "Office" — not those apps.
  const names = (text, opts) => refineMatch(matchCatalogItem(catalog(), text), opts).candidates.map((c) => c.name);
  for (const n of ['Offboarding', 'Office 365']) assert.ok(!names('I need time off').includes(n), n);
  assert.equal(opens('I need office 365'), 'Office 365');
  assert.equal(opens('I need hibob access'), 'HiBob');
  // While typing, a partial last word still suggests ("fig" → Figma).
  assert.ok(names('i need fig', { typing: true }).includes('Figma'));
});

test('anything about the building access card opens the card form — lost, broken or new', () => {
  for (const text of [
    'i lost my access card',
    'I lost my badge',
    'my access card was stolen',
    'access card stopped working',
    "my key card doesn't open the door",
    'I need a new access card',
    'how do I get an access card',
    'new badge please',
    'lost my fob',
    'nfc card',
    'access card for Arben, he starts Monday',
  ]) assert.equal(opens(text), 'NFC Access Card', text);
  // Not the card: a corporate card, a how-to, a ticket number, a stolen laptop.
  assert.equal(opens('I need a corporate card for my business travel'), 'Corporate card');
  for (const text of ['I lost my corporate card', 'how do I use my access card on the new doors',
    'how do I request an access card', 'IT-12345 access card', 'my laptop was stolen']) {
    assert.notEqual(opens(text), 'NFC Access Card', text);
  }
  // The returned item is the catalog row, without the matcher's memo.
  assert.equal(routeAsk('lost my badge', catalog()).item.__idx, undefined);
});
