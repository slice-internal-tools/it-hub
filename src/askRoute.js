// Where something typed into Slice Help should go — the routing rules behind
// the Help box, kept free of React so they can be tested on their own
// (test/ask-route.test.mjs). The people typing are everyone at Slice — sales,
// phones, the call centre, Finance, HR — so these have to understand plain
// everyday wording, not IT vocabulary.
import { matchFromText as matchCatalogText, extractQueryTerms, WEIGHTS } from './catalogSearch.js';

// Classify a chat query as an access/service request vs a broken-thing issue.
// Used by the end-of-chat "Submit a ticket" flow to decide whether to route the
// person into the service catalog (a request) or a normal incident ticket.
// Conservative: a clear "broken" signal always wins (so "1Password won't open"
// stays an issue), and we only call it a request on explicit access phrasing.
function detectAccessRequest(text) {
  const s = ' ' + String(text || '').toLowerCase() + ' ';
  const isProblem = /(not working|isn['’]?t working|doesn['’]?t work|won['’]?t|can['’]?t|cannot|broken|\berror|\bfail|crash|freez|\bis down\b|stuck|locked out|reset|forgot|expired|disconnect|no (audio|sound|internet|wi-?fi|connection))/.test(s);
  const isRequest = /(access to|need access|request access|get access|\bgrant\b|provision|set me up|sign me up|add me to|added to|invite to|onboard me|licen[sc]e|need (a |an )?(account|seat|login)|account for|enable .{0,24} for me)/.test(s);
  return { isProblem, isRequest };
}

/**
 * Work out which catalog item a hero-search phrase is asking for.
 *
 * This used to be two hand-rolled passes: full item name appears verbatim,
 * then "a >=4-char token of the name appears", against a hardcoded stopword
 * list, returning the FIRST hit from a list sorted by name length. It missed
 * the cases people actually type:
 *
 *   "I need excel"        -> nothing. The alias is in `tags`, never read.
 *   "licence for slak"    -> nothing. No typo tolerance.
 *   "can I get gcp"       -> nothing. No acronyms.
 *   first-match-not-best  -> a long item containing a common word won over a
 *                            better short one, because the only ordering was
 *                            name length.
 *
 * It now defers to the shared scorer (see catalogSearch.js), which handles
 * all of the above and — the part that changes the UX — returns a RANKED list
 * with a confidence, so the caller can tell "definitely Figma" apart from
 * "might be one of these three".
 *
 * @returns {{best: object|null, strong: boolean, candidates: object[]}}
 */
function matchCatalogItem(catalog, text) {
  if (!Array.isArray(catalog) || !catalog.length) return { best: null, strong: false, candidates: [] };
  // Every real match, not just the top few: "GitHub access" fits a dozen
  // GitHub orgs, and the page offers them all (a few up front, then "See all").
  const { candidates, terms } = matchCatalogText(catalog, text, { limit: 60 });
  const best = candidates[0] || null;
  return {
    best,
    // The stopword-stripped words worth searching on — "figma" out of "hi,
    // could I please get access to figma for the new brand work?".
    terms,
    // Only a `strong` hit earns the right to skip straight into an item's
    // request form. Dropping someone into the wrong app's form is worse than
    // showing them a short list, because the form is several fields long
    // before it becomes obvious it's the wrong thing.
    strong: !!best && best._confidence === 'strong',
    candidates,
  };
}

function extractTicketNumber(text) {
  const m = String(text || '').match(/\b(IT|INC|REQ|TKT|SR)[-\s]?(\d{3,7})\b/i);
  return m ? `${m[1].toUpperCase()}-${m[2]}` : null;
}

// ── One box, three outcomes ────────────────────────────────────────────────
// Everything typed into the Help box goes one of three ways, and the Enter
// key, the instant suggestions and the answer page all ask THIS function so
// they can never disagree:
//   item — a clear request for one catalog item ("I need Figma"): straight to
//          its request form, no questions in between.
//   ask  — everything else: the answer page. A request that fits several
//          items gets them there as one-click choices, above the answer.
// Only a `strong` match may skip the answer page. The form is several fields
// long before a wrong guess becomes obvious, so a near-tie never auto-opens.
// How people actually ask for things — "can I have Zoom", "please give me
// Slack", "how do I get Adobe", "order me a headset", "zoom pls".
const WANTS_RE = /\b(need|needs|want|wanna|get|getting|request|install|licen[cs]e|seat|account for|access|have|give me|gimme|order|buy|add me|sign me up|set me up|apply for|pls|please)\b/i;
// …and what looks like asking but isn't a new request: help using something
// you already have, or getting rid of it. These get an answer, never a form —
// "I need help with Zoom" must not open a Zoom request.
const NOT_A_REQUEST = /\b(help (with|using|me with|me use)|how (do|can|should|to|would) (i |we |you )?(use|set ?up|configure|change|fix|connect|share|log ?in|sign ?in|turn|find|open|request|submit|book|apply|take|check|see|view|file|claim|enter|track|update|cancel)|cancel|remove|delete|revoke|uninstall|deactivate|close (my|the)|leave|stop|unsubscribe|transfer|refund|return|downgrade|problem|issue|question|wrong|missing|lost|stolen|broke|slow|update|password|forgot|reset|locked|blocked|not (showing|loading|syncing|receiving|getting)|anymore|no longer)\b/i;
function notARequest(text) { return NOT_A_REQUEST.test(String(text || '')); }
function wantsSomething(text, det = detectAccessRequest(text)) {
  const t = String(text || '');
  if (det.isProblem || NOT_A_REQUEST.test(t)) return false;
  return det.isRequest || WANTS_RE.test(t);
}
// The one app a match is sure about, or null. A strong top hit isn't enough
// on its own when the words name a SECOND app too: "GitHub and Jira" must not
// open GitHub and quietly drop Jira. A runner-up counts as a second app only
// when it was matched by a word the top app doesn't explain — "Adobe Creative
// Cloud" also scores Sales Cloud on "cloud", but that's still one app.
function catalogText(it) {
  return [it.name, [].concat(it.tags || []).join(' '), [].concat(it.keywords || []).join(' ')].join(' ').toLowerCase();
}
//
// The reverse also holds: a top hit only marked 'likely' because a runner-up
// scored close can still be the one — when the runner-up matched nothing the
// top doesn't also explain, and the top explains more. "macbook pro" next to
// an "Adobe Acrobat Pro" is MacBook Pro (Acrobat only shares "pro"); "sho"
// between Shopify and Shortcut is a real tie and stays undecided.
function soleMatch(m) {
  if (!m || !m.best) return null;
  const terms = m.terms || [];
  const top = catalogText(m.best);
  const said = (it) => terms.filter((t) => catalogText(it).includes(t));
  if (m.strong) {
    const another = m.candidates.slice(1).some((c) => c._confidence === 'strong'
      && terms.some((t) => catalogText(c).includes(t) && !top.includes(t)));
    return another ? null : m.best;
  }
  // 'likely' from a near-tie only (a score that would be strong on its own).
  if (m.best._confidence !== 'likely' || !(m.best._score >= WEIGHTS.TAG_EXACT)) return null;
  const mine = said(m.best);
  if (mine.length < 2) return null;
  const outdone = m.candidates.slice(1).every((c) => {
    const theirs = said(c);
    return theirs.length < mine.length && theirs.every((t) => mine.includes(t));
  });
  return outdone ? m.best : null;
}
// A short word that is only the START of a longer word in an app's name is
// not naming that app: "time off" must not find Offboarding or Office 365.
// While someone is still typing, their last word is allowed to be partial
// ("fig" → Figma); in a finished question it isn't.
function shortPrefixOnly(c, terms, typingTerm) {
  const hay = catalogText(c);
  const words = hay.split(/[^a-z0-9]+/).filter(Boolean);
  const hits = terms.filter((t) => hay.includes(t));
  if (!hits.length) return false; // a typo match ("slak") — the scorer vouched for it
  return hits.every((t) => t.length <= 3 && t !== typingTerm && !words.includes(t) && words.some((w) => w.startsWith(t)));
}
function refineMatch(m, { typing = false } = {}) {
  if (!m || !m.candidates) return m;
  const terms = m.terms || [];
  const typingTerm = typing ? terms[terms.length - 1] : null;
  const candidates = m.candidates.filter((c) => !shortPrefixOnly(c, terms, typingTerm));
  const best = candidates[0] || null;
  return { ...m, candidates, best, strong: !!best && best === m.best && m.strong };
}
// The building access card. Whatever happened to it — lost, stolen, broken,
// stopped opening the door, or you simply need one — the answer is the card's
// request form, so "I lost my access card" opens it instead of an answer page
// (a plain "lost" otherwise means "not a request"). The general matcher can't
// get here on its own: "access" is filler in every other request, so it's
// dropped and "card" alone lands on Corporate card. People also call it a
// badge, key card, fob or door pass.
const ACCESS_CARD_SAID = /\b(nfc|(access|key|swipe|entry|door|building|office|security) ?(cards?|pass(es)?|badges?|fobs?)|badges?|key ?fobs?|fobs?)\b/i;
// The catalog item it means — by its name, tags or keywords, never a
// description (plenty of those mention badges in passing).
const ACCESS_CARD_ITEM = /\b(nfc|access ?cards?|key ?cards?|badges?)\b/i;
// A how-to about the card ("how do I use my badge on the new doors") is a
// question; it still gets an answer. Same how-to words as NOT_A_REQUEST, so
// "how do I get an access card" still opens the form, like "how do I get
// photoshop" does.
const HOW_TO = /\bhow (do|can|should|to|would) (i |we |you )?(use|set ?up|configure|change|fix|connect|share|log ?in|sign ?in|turn|find|open|request|submit|book|apply|take|check|see|view|file|claim|enter|track|update|cancel)\b/i;
function accessCardItem(text, catalog) {
  const t = String(text || '');
  if (!ACCESS_CARD_SAID.test(t) || HOW_TO.test(t) || extractTicketNumber(t)) return null;
  if (!Array.isArray(catalog)) return null;
  const items = catalog.filter((c) => c && ACCESS_CARD_ITEM.test(catalogText(c)));
  // More than one card item is a real choice — let the answer page offer them.
  if (items.length !== 1) return null;
  const { __idx, ...item } = items[0]; // the matcher's memo, not part of the item
  return item;
}

function routeAsk(text, catalog) {
  const t = String(text || '').trim();
  const card = accessCardItem(t, catalog);
  if (card) return { kind: 'item', item: card };
  const det = detectAccessRequest(t);
  if (!t || !wantsSomething(t, det) || extractTicketNumber(t) || !Array.isArray(catalog) || !catalog.length) return { kind: 'ask' };
  const item = soleMatch(refineMatch(matchCatalogItem(catalog, t)));
  return item ? { kind: 'item', item } : { kind: 'ask' };
}

// Which team a free-text request or problem belongs to, for the team picker
// on a custom request / report. Conservative: IT unless the words are
// unmistakably HR's or Finance's.
// "hr" alone, but not as hours ("2 hr", "24hr").
const HR_WORDS = /\b((?<!\d\s?)hr|human resources|people ?ops|people operations|payslips?|pay ?slip|payroll|salary|time off|vacation|holiday allowance|\bpto\b|sick (day|leave)|parental leave|maternity|paternity|benefits?|pension|employment (letter|verification)|contract of employment|hibob|bob profile)\b/i;
const FIN_WORDS = /\b(finance|finance team|accounting|accounts payable|expenses?|expense report|invoices?|reimburse\w*|card limit|corporate card|company card|purchase order|\bpo\b|vendor payment|cost cent(re|er)|budget approval)\b/i;
function guessTeam(text) {
  const t = String(text || '');
  const hr = HR_WORDS.test(t), fin = FIN_WORDS.test(t);
  if (hr && !fin) return 'hr';
  if (fin && !hr) return 'finance';
  return 'it';
}

// "…for Arben" → the colleague a request is for. Only the name is guessed
// here; the caller confirms it against the directory and uses it only when
// exactly one person answers to it.
const NOT_A_NAME = new Set(['me', 'my', 'myself', 'mine', 'the', 'a', 'an', 'our', 'us', 'we', 'him', 'her', 'them', 'his', 'their', 'this', 'that',
  'it', 'its', 'all', 'everyone', 'everybody', 'someone', 'somebody', 'team', 'work', 'new', 'now', 'today', 'tomorrow', 'next', 'monday', 'tuesday',
  'wednesday', 'thursday', 'friday', 'weekend', 'week', 'month', 'starter', 'starters', 'project', 'client', 'clients', 'meeting', 'meetings', 'testing',
  'design', 'marketing', 'sales', 'finance', 'hr', 'it', 'access', 'some', 'one', 'two', 'both', 'free', 'home', 'office', 'remote', 'personal', 'business']);
// Everyone a request is for, from the words: "for Bojan Kolarovski", "for
// Bojan, Arben and elira@slice.com", "for me and Arben". Only names are
// guessed here — the caller checks each against the directory, adds the ones
// that match exactly one person, and offers a pick-list for the rest.
//   emails  — every email address in the text
//   names   — [{ first, last }] from the "for …" part(s)
//   me      — "me"/"myself" was one of them ("for me and Arben")
//   group   — "for 3 people" / "for my team": for others, names to come
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*/g;
const NAME_WORD = /^[A-Za-zÀ-ž][A-Za-zÀ-ž'’-]{0,30}$/;
const LIST_END = /\b(?:to|so|because|since|by|please|pls|asap|today|tomorrow|starting|from|who|which|that|in|on|at|with|thanks|thank)\b/i;
const GROUP_RE = /\bfor\s+(?:(?:\d+(?:\s*-\s*\d+)?|two|three|four|five|six|a few|a couple of|several|some|multiple|all)\s+)?(?:people|persons|colleagues|users|teammates|team mates|new (?:starters|hires|joiners)|of them|my team|our team|the team)\b/i;
function recipientsIn(text) {
  const t = String(text || '');
  const emails = [...new Set((t.match(EMAIL_RE) || []).map((e) => e.toLowerCase()))];
  const names = [];
  let me = false;
  // Each "for" starts its own list: "github for the new project for Arben".
  const pieces = t.split(/\bfor\s+/i).slice(1);
  for (const piece of pieces) {
    const clause = piece.split(/[.!?\n]/)[0].replace(EMAIL_RE, ' ').split(LIST_END)[0];
    for (const part of clause.split(/,|;|&|\+|\/|\band\b|\bor\b/i)) {
      const words = part.trim().replace(/^(?:mr|ms|mrs|dr)\.?\s+/i, '').split(/\s+/).filter(Boolean);
      if (!words.length || words.length > 3) continue;
      const first = words[0].toLowerCase();
      if (first === 'me' || first === 'myself') { if (words.length === 1) me = true; continue; }
      if (NOT_A_NAME.has(first) || !words.every((w) => NAME_WORD.test(w)) || words[0].length < 2) continue;
      if (!names.some((n) => n.first.toLowerCase() === first && n.last.toLowerCase() === words.slice(1).join(' ').toLowerCase())) {
        names.push({ first: words[0], last: words.slice(1).join(' ') });
      }
    }
  }
  return { emails, names: names.slice(0, 8), me, group: GROUP_RE.test(t) };
}
function recipientNameIn(text) {
  return recipientsIn(text).names[0] || null;
}
// The words someone typed become the request's "Why do you need it?" — but
// only when they say more than the app's name ("Figma to review the menu
// designs", not "Figma access").
function justificationFrom(text, item, person) {
  const t = String(text || '').trim();
  if (!t || !item) return '';
  const known = new Set([
    ...extractQueryTerms(item.name || ''),
    ...extractQueryTerms((Array.isArray(item.tags) ? item.tags.join(' ') : String(item.tags || ''))),
    ...[].concat(person || []).flatMap((p) => extractQueryTerms(`${p.name || ''} ${p.email || ''}`)),
    ...recipientsIn(t).names.flatMap((n) => extractQueryTerms(`${n.first} ${n.last}`)),
  ]);
  const said = extractQueryTerms(t.replace(EMAIL_RE, ' ')).filter((w) => !known.has(w) && !String(item.name || '').toLowerCase().includes(w));
  if (said.length < 2) return '';
  const s = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?]$/.test(s) ? s : s + '.';
}

export { refineMatch, recipientsIn, notARequest, detectAccessRequest, matchCatalogItem, extractTicketNumber, wantsSomething, soleMatch, accessCardItem, routeAsk, guessTeam, recipientNameIn, justificationFrom, catalogText };
