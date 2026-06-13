// Helper the brain uses to answer one message:
//   node respond.js <id> "<reply text>"
// Writes the reply to outbox/<id>.txt and creates the outbox/<id>.done marker,
// which the server streams to the browser over SSE.

const fs = require('fs');
const path = require('path');

const [, , id, ...rest] = process.argv;
if (!id || rest.length === 0) {
  console.error('usage: node respond.js <id> "<text>"');
  process.exit(1);
}

const text = rest.join(' ');
const OUTBOX = path.join(__dirname, 'data', 'outbox');
fs.mkdirSync(OUTBOX, { recursive: true });

fs.writeFileSync(path.join(OUTBOX, id + '.txt'), text);
fs.writeFileSync(path.join(OUTBOX, id + '.done'), '');
console.log(`wrote reply for ${id} (${text.length} chars)`);
