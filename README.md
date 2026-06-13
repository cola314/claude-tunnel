# claude-tunnel

**Chat with a live, running Claude Code session over the web — through a file backchannel + SSE.**

A CLI agent like Claude Code can't listen on a port. So instead of giving it an inbound
socket, `claude-tunnel` bridges the browser and the agent through plain **files**: the web
side appends messages to an inbox file, the agent watches that file and writes replies to an
outbox file, and the server streams those replies back to the browser over **SSE**.

## Why

The usual way to put Claude Code behind a web app is to spawn `claude -p "..."` per request.
That's **stateless** — every call starts from a blank context. `claude-tunnel` takes the
opposite approach: it talks to **one persistent, already-running session** that keeps its full
context, tools, and working state across turns. You're chatting with the *same* agent, not a
fresh one each time.

That makes it a good fit when you want a long-lived, context-rich agent reachable from a
browser — a personal assistant, a coaching bot, an ops helper — running locally on your own
machine.

## How it works

```
┌──────────────────────────┐
│  Browser (chat UI)        │
└──────┬───────────▲────────┘
   ① POST /chat     │ ⑥ SSE: chunk / done
       │            │
       ▼            │
┌──────────────────────────┐
│  server.js (Express)      │  :8787
└──┬───────────────▲────────┘
 ② append      ⑤ tail (80ms poll,
   │              multi-byte safe)
   ▼              │
┌─────────────────────────────────────────┐
│  file backchannel (data/)                │
│   inbox.jsonl        outbox/<id>.txt     │
│   {id,text,ts}       outbox/<id>.done    │
└────┬──────────────────────▲──────────────┘
  ③ watch (tail -f)     ④ write txt + .done
     │                       │
     ▼                       │
┌────┴───────────────────────┴─────────────┐
│  brain — one of:                          │
│   [A] a live Claude Code session          │
│   [B] responder-mock.js (demo/tests)      │
└───────────────────────────────────────────┘
```

1. Browser sends a message → `POST /chat`.
2. Server appends `{id, text, ts}` to `inbox.jsonl`, returns `{id}`; browser opens `GET /stream/<id>` (SSE).
3. The brain notices the new inbox line (`tail -f`, or polling).
4. The brain writes its reply to `outbox/<id>.txt` and creates `outbox/<id>.done`.
5. The server tails the outbox file, tracking a byte offset.
6. New bytes go out as `chunk` SSE events; when `.done` appears it sends `done` and closes.

The server and the brain never call each other — the **filesystem is the message queue and
streaming buffer**. That means you can swap the brain (mock → live session → anything) without
touching the server, and messages survive in the inbox if the brain is briefly down.

### The contract

- **inbox** — `data/inbox.jsonl`, append-only, one JSON object per line: `{id, text, ts}`
- **outbox** — `data/outbox/<id>.txt` (reply body, may grow incrementally) + `data/outbox/<id>.done` (completion marker)
- **id** correlates request ↔ reply ↔ SSE stream, so concurrent conversations don't mix.

## Quick start (zero-setup demo)

```bash
npm install
node server.js          # http://localhost:8787
node responder-mock.js  # in another terminal — auto-echo brain
```

Open http://localhost:8787 and type. The mock echoes your message back one character at a
time, so you can see the SSE stream arrive.

## Use a live Claude Code session as the brain

Stop the mock. Then, inside a running Claude Code session, subscribe to the inbox and answer
each message yourself:

```bash
# subscribe — each new inbox line is a new message
tail -n 0 -f data/inbox.jsonl

# answer a message (id comes from the inbox line)
node respond.js <id> "your reply here"
```

`respond.js` writes `outbox/<id>.txt` + `.done`, and the server streams it to the browser.
Now the browser is talking to your actual running agent, with full context.

## Files

| file | role |
|------|------|
| `server.js` | Express server: `POST /chat` (enqueue) + `GET /stream/:id` (tail → SSE) |
| `public/index.html` | minimal chat UI (`EventSource` streaming) |
| `responder-mock.js` | auto-echo brain for the zero-setup demo / tests |
| `respond.js` | helper a live brain uses to answer one message |

## Limitations

- **One brain = serial processing.** A single live session handles messages one at a time.
  Great for personal/local use; for many concurrent users you'd need a session pool.
- **Polling latency.** The outbox→server side polls every 80ms; imperceptible locally, not
  zero. Swap to `fs.watch` if you need it tighter.
- **No auth.** Don't expose this to the internet as-is — add a token gate first.
- **Cleanup.** `outbox/` accumulates one file per message; prune periodically for long runs.
- **`.done` is a contract.** If a brain writes `.txt` but never `.done`, that stream won't close.

## Configuration

`PORT` environment variable (default `8787`).

## License

MIT © cola314
