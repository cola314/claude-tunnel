// claude-tunnel server
// browser <-> file backchannel <-> brain (a live Claude Code session, or any responder)
//
// Contract:
//   POST /chat        body {text}   -> append one line to inbox.jsonl, return {id}
//   GET  /stream/:id  (SSE)         -> tail outbox/<id>.txt, emit `chunk` events
//                                      when outbox/<id>.done appears, emit `done` and close
//
// The brain (whoever answers) just reads new lines from inbox.jsonl and writes the reply
// to outbox/<id>.txt. It can be:
//   - responder-mock.js   (auto-echo, for a zero-setup demo / tests)
//   - a live Claude Code session subscribing to inbox via Monitor + respond.js

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { StringDecoder } = require('string_decoder');

const ROOT = __dirname;
const DATA = path.join(ROOT, 'data');
const OUTBOX = path.join(DATA, 'outbox');
const INBOX = path.join(DATA, 'inbox.jsonl');

fs.mkdirSync(OUTBOX, { recursive: true });
if (!fs.existsSync(INBOX)) fs.writeFileSync(INBOX, '');

const app = express();
app.use(express.json());
app.use(express.static(path.join(ROOT, 'public')));

// Enqueue a user message into the inbox.
app.post('/chat', (req, res) => {
  const text = ((req.body && req.body.text) || '').toString();
  if (!text.trim()) return res.status(400).json({ error: 'empty message' });
  const id = Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex');
  fs.appendFileSync(INBOX, JSON.stringify({ id, text, ts: Date.now() }) + '\n');
  res.json({ id });
});

// Stream the reply for one id over SSE.
app.get('/stream/:id', (req, res) => {
  const id = req.params.id.replace(/[^a-z0-9-]/gi, '');
  const txtPath = path.join(OUTBOX, id + '.txt');
  const donePath = path.join(OUTBOX, id + '.done');

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const send = (event, data) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  let offset = 0;
  const decoder = new StringDecoder('utf8'); // safe across multi-byte boundaries

  const drain = () => {
    if (!fs.existsSync(txtPath)) return;
    const buf = fs.readFileSync(txtPath);
    if (buf.length > offset) {
      const chunk = decoder.write(buf.subarray(offset));
      offset = buf.length;
      if (chunk) send('chunk', chunk);
    }
  };

  const tick = () => {
    try {
      drain();
      if (fs.existsSync(donePath)) {
        drain(); // flush the tail
        send('done', {});
        clearInterval(timer);
        res.end();
      }
    } catch (_) {
      /* ignore transient IO errors, retry next tick */
    }
  };

  const timer = setInterval(tick, 80);
  send('open', { id });
  tick();

  req.on('close', () => clearInterval(timer));
});

const PORT = process.env.PORT || 8787;
app.listen(PORT, () => {
  console.log(`claude-tunnel listening on http://localhost:${PORT}`);
});
