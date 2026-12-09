const express = require('express');

const app = express();
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

const PORT = process.env.PORT || 3000;
const TRUNK_ID = process.env.GENESYS_TRUNK_ID || 'trmum1d82abbc82cd0dde5591a1l';
const SECRET = process.env.SHARED_SECRET || ''; // optional: add ?key=<secret> to Exotel URLs

// In-memory store keyed by CallSid. Fine for one instance; use Redis for several.
const store = new Map();
const TTL_MS = 30 * 60 * 1000;

function params(req) {
  return { ...req.query, ...req.body }; // Exotel may send GET or POST
}

function authorised(req) {
  return !SECRET || params(req).key === SECRET;
}

// Replace with your real lookup (DB / API) if values differ per call
function buildCallData(p) {
  return {
    client: 'cx',
    language: 'Hindi',
    conversation_id: p.CustomField || 'cabcx-01M5VW9QGNMXVXQM4G7PFGABNJ',
    tenant: 'atomberg'
  };
}

// 1. Passthru applet URL: save data, reply 200 so the flow continues
app.all('/exotel/passthru', (req, res) => {
  if (!authorised(req)) return res.status(403).send();
  const p = params(req);
  if (p.CallSid) {
    store.set(p.CallSid, { data: buildCallData(p), at: Date.now() });
  }
  console.log('passthru', p.CallSid, p.CallFrom);
  res.status(200).send();
});

// 2. Connect applet Dynamic URL: return trunk + custom SIP params
app.all('/exotel/connect', (req, res) => {
  if (!authorised(req)) return res.status(403).send();
  const p = params(req);
  const saved = store.get(p.CallSid);
  const data = saved ? saved.data : buildCallData(p);

  const body = {
    fetch_after_attempt: false,
    destination: { trunk: TRUNK_ID },
    custom_params: new URLSearchParams(data).toString(),
    record: true
  };
  console.log('connect', p.CallSid, body.custom_params);
  res.set('Content-Type', 'application/json').status(200).send(JSON.stringify(body));
});

app.get('/health', (_req, res) => res.send('ok'));

// Clear old entries
setInterval(() => {
  const now = Date.now();
  for (const [sid, v] of store) if (now - v.at > TTL_MS) store.delete(sid);
}, 5 * 60 * 1000);

app.listen(PORT, () => console.log(`listening on ${PORT}`));
