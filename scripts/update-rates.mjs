import fs from 'node:fs';

const RATE_FILE = 'rates.json';
const LEAGUE = 'Runes of Aldur';

const URLS = [
  `https://poe.ninja/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(LEAGUE)}&type=Currency`,
  `https://poe.ninja/api/data/currencyoverview?league=${encodeURIComponent(LEAGUE)}&type=Currency`
];

function pos(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function makeRates(divInChaos, exInChaos) {
  const d = pos(divInChaos);
  const e = pos(exInChaos);
  if (!d || !e) return null;
  const chaosToEx = e < 1 ? e : 1 / e;
  const divToEx = d;
  const divToChaos = divToEx / chaosToEx;
  return {
    divToEx: Number(divToEx.toFixed(3)),
    chaosToEx: Number(chaosToEx.toFixed(5)),
    divToChaos: Number(divToChaos.toFixed(3))
  };
}

function parseJson(json) {
  if (!json || typeof json !== 'object') return null;

  if (Array.isArray(json.lines)) {
    let divC = null;
    let exC = null;
    for (const row of json.lines) {
      const name = String(row?.currencyTypeName || '').trim();
      const val = pos(row?.chaosEquivalent);
      if (!val) continue;
      if (name === 'Divine Orb') divC = val;
      if (name === 'Exalted Orb') exC = val;
    }
    const r = makeRates(divC, exC);
    if (r) return r;
  }

  const items = Array.isArray(json.items) ? json.items : [];
  const rates = json.rates && typeof json.rates === 'object' ? json.rates : null;
  const idMap = new Map();
  for (const it of items) {
    const id = it?.id ?? it?.currencyId;
    const name = String(it?.name || it?.text || it?.currencyTypeName || '').trim();
    if (id !== undefined && name) idMap.set(String(id), name);
  }

  let divId = null;
  let exId = null;
  let chaosId = null;
  for (const [id, name] of idMap.entries()) {
    if (name === 'Divine Orb') divId = id;
    if (name === 'Exalted Orb') exId = id;
    if (name === 'Chaos Orb') chaosId = id;
  }

  if (rates && chaosId) {
    const cVal = pos(rates[chaosId]?.primaryValue ?? rates[chaosId]?.value ?? rates[chaosId]);
    const dVal = divId ? pos(rates[divId]?.primaryValue ?? rates[divId]?.value ?? rates[divId]) : null;
    const eVal = exId ? pos(rates[exId]?.primaryValue ?? rates[exId]?.value ?? rates[exId]) : null;
    if (dVal && eVal) {
      const r = makeRates(cVal ? dVal / cVal : dVal, cVal ? eVal / cVal : eVal);
      if (r) return r;
    }
  }

  return null;
}

async function main() {
  let prev = { divToEx: null, chaosToEx: null, divToChaos: null };
  try {
    prev = JSON.parse(fs.readFileSync(RATE_FILE, 'utf8'));
  } catch {}

  let parsed = null;
  for (const url of URLS) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }
      });
      console.log('URL:', url, 'Status:', res.status);
      if (!res.ok) continue;
      const json = await res.json();
      parsed = parseJson(json);
      if (parsed) break;
      console.log('Keys:', Object.keys(json));
    } catch (err) {
      console.log('Error:', err?.message || String(err));
    }
  }

  const out = {
    divToEx: parsed?.divToEx ?? prev?.divToEx ?? null,
    chaosToEx: parsed?.chaosToEx ?? prev?.chaosToEx ?? null,
    divToChaos: parsed?.divToChaos ?? prev?.divToChaos ?? null,
    source: 'poe.ninja',
    updatedAt: new Date().toISOString()
  };

  fs.writeFileSync(RATE_FILE, JSON.stringify(out, null, 2) + '\n');
  console.log('Output:', out);
}

main();
