// One-line plain-text summaries of a guide body, shared by the local guide
// table and the SliceDesk adapter.

// A one-line plain-text summary of a guide body (Markdown or editor HTML) for
// list cards: drops the leading "# Title" heading, markup, links and images,
// and keeps the first real paragraph, cut on a word boundary.
export function guideExcerpt(body, title, max = 160) {
  let t = String(body || '');
  t = t.replace(/<[^>]+>/g, ' ');                       // editor HTML
  t = t.replace(/^\s*#{1,6}\s+.*$/m, (h) =>             // first heading = title
    (String(title || '').trim() && h.toLowerCase().includes(String(title).trim().toLowerCase().slice(0, 12))) ? '' : h);
  const para = t.split(/\n\s*\n/).map((p) => p
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')              // images
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')            // links → text
    .replace(/^\s*(#{1,6}|[-*+]|\d+\.|>)\s*/gm, '')       // headings, bullets, quotes
    .replace(/[*_`~]+/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()).find((p) => p.length >= 30) || '';
  if (para.length <= max) return para;
  const cut = para.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).replace(/[,.;:\s]+$/, '') + '…';
}

// What the Ask box's suggestions show under a guide's title: its first step
// when the guide is written as "## Step 1: …" (the thing to try first), else
// the opening paragraph.
export function guidePreview(body, title, max = 140) {
  const t = String(body || '').replace(/<[^>]+>/g, ' ');
  const m = t.match(/^\s*#{1,6}\s*Step\s*1\s*[:.\-–—]\s*(.+)$/im);
  if (m) {
    const step = m[1].replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`~]+/g, '').replace(/\s+/g, ' ').trim();
    if (step) return 'Step 1: ' + (step.length > max ? step.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : step);
  }
  return guideExcerpt(t, title, max);
}
