#!/usr/bin/env node
// Bubob Local Loopback CLI — send notifications, custom status tiles, or agent events to the Glass Notch
// Usage:
//   node bubob-cli.mjs notify "Build Finished" "All 24 tests passed"
//   node bubob-cli.mjs tile deploy "Prod Deploy" "v2.4 live" 120
//   node bubob-cli.mjs tile-rm deploy
//   node bubob-cli.mjs agent hermes "Refactoring API" working

const PORT = Number(process.env.BUBOB_PORT || 47821);
const BASE = `http://127.0.0.1:${PORT}`;
const [, , cmd, ...args] = process.argv;

async function post(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`HTTP ${res.status}: ${text}`);
    process.exit(1);
  }
  console.log(text);
}

async function main() {
  if (cmd === 'notify') {
    const [title = 'Bubob Notice', body = ''] = args;
    await post('/notify', { title, body });
  } else if (cmd === 'tile') {
    const [id = 'custom', label = 'Status', value = 'OK', ttl = '0'] = args;
    await post('/tile', { id, label, value, ttlSec: Number(ttl) || undefined });
  } else if (cmd === 'tile-rm') {
    const [id = 'custom'] = args;
    const res = await fetch(`${BASE}/tile/${encodeURIComponent(id)}`, { method: 'DELETE' });
    console.log(await res.text());
  } else if (cmd === 'agent') {
    const [agent = 'hermes', summary = 'Working...', status = 'working', project = 'cli'] = args;
    await post('/api/agent/event', { agent, latestSummary: summary, status, project });
  } else {
    console.log('Bubob CLI\n  notify <title> [body]\n  tile <id> <label> <value> [ttlSec]\n  tile-rm <id>\n  agent <kind> <summary> [working|completed|idle] [project]');
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
