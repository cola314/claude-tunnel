// Mock brain for a zero-setup demo / tests.
// Polls inbox.jsonl and auto-echoes each new message, writing one character at a time
// so you can watch the SSE stream arrive in the browser.
//
// In real use this role is played by a live Claude Code session (see respond.js + README).

const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, 'data');
const OUTBOX = path.join(DATA, 'outbox');
const INBOX = path.join(DATA, 'inbox.jsonl');

fs.mkdirSync(OUTBOX, { recursive: true });
if (!fs.existsSync(INBOX)) fs.writeFileSync(INBOX, '');

// Skip lines that already exist; only handle new ones.
let processed = fs.readFileSync(INBOX, 'utf8').split('\n').filter(Boolean).length;
console.log(`mock responder watching ${INBOX} (from line ${processed})`);

setInterval(() => {
  let lines;
  try {
    lines = fs.readFileSync(INBOX, 'utf8').split('\n').filter(Boolean);
  } catch (_) {
    return;
  }
  while (processed < lines.length) {
    const raw = lines[processed++];
    try {
      respond(JSON.parse(raw));
    } catch (_) {
      /* ignore malformed line */
    }
  }
}, 150);

async function respond(msg) {
  const reply = `echo: "${msg.text}" — tunnel is working. ✅`;
  const txt = path.join(OUTBOX, msg.id + '.txt');
  const done = path.join(OUTBOX, msg.id + '.done');
  fs.writeFileSync(txt, '');
  for (const ch of reply) {
    // append per code point (multi-byte safe)
    fs.appendFileSync(txt, ch);
    await new Promise((r) => setTimeout(r, 25));
  }
  fs.writeFileSync(done, '');
  console.log(`responded to ${msg.id}: ${msg.text}`);
}
