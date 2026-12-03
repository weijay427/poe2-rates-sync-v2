JavaScript
import fs from 'node:fs';

const RATE_FILE = 'rates.json';
const LEAGUE = 'Runes of Aldur';
const URL = `https://poe.ninja/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(LEAGUE)}&type=Currency`;

function pos(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function extractLineValue(row) {
  if (!row || typeof row !== 'object') return null;
  const candidates = [
    row.primaryValue,
    row.chaosValue,
    row.value,
    row.exchangeRate,
    row.rate
  ];
  for (const c of candidates) {
    const val = pos(c);
    if (val) return val;
  }
  return null;
}

function buildRates(divInChaos, exInChaos) {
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

function parsePoE2Exchange(json) {
  const items = Array.isArray(json?.items) ? json.items : [];
  const lines = Array.isArray(json?.lines) ? json.lines : [];

  const nameToId = new Map();
  for (const it of items) {
    const name = String(it?.name || it?.text || '').trim();
    const id = it?.id ?? it?.currencyId;
    if (name && id !== undefined) {
      nameToId.set(name, String(id));
    }
  }

  const divId = nameToId.get('Divine Orb') || null;
  const exId = nameToId.get('Exalted Orb') || null;
  const chaosId = nameToId.get('Chaos Orb') || null;

  const idToVal = new Map();
  for (const row of lines) {
    const id = row?.id ?? row?.currencyId ?? row?.itemId;
    const val = extractLineValue(row);
    if (id !== undefined && val) {
      idToVal.set(String(id), val);
    }
  }

  const divRaw = divId ? idToVal.get(divId) : null;
  const exRaw = exId ? idToVal.get(exId) : null;
  const chaosRaw = chaosId ? idToVal.get(chaosId) : null;

  if (divRaw && exRaw) {
    const divInChaos = chaosRaw ? divRaw / chaosRaw : divRaw;
    const exInChaos = chaosRaw ? exRaw / chaosRaw : exRaw;
    return buildRates(divInChaos, exInChaos);
  }

  return {
    debug: {
      foundIds: { divId, exId, chaosId },
      foundVals: { divRaw, exRaw, chaosRaw },
      sampleItem: items[0] || null,
      sampleLine: lines[0] || null
    }
  };
}

async function main() {
  let prev = { divToEx: null, chaosToEx: null, divToChaos: null };
  try {
    prev = JSON.parse(fs.readFileSync(RATE_FILE, 'utf8'));
  } catch {}

  let nextRates = null;

  try {
    const res = await fetch(URL, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }
    });
    console.log('Status:', res.status);
    if (res.ok) {
      const json = await res.json();
      const parsed = parsePoE2Exchange(json);
      if (parsed && parsed.divToEx) {
        nextRates = parsed;
      } else if (parsed?.debug) {
        console.log('Debug info:', JSON.stringify(parsed.debug));
      }
    }
  } catch (err) {
    console.log('Fetch error:', err?.message || String(err));
  }

  const out = {
    divToEx: nextRates?.divToEx ?? prev?.divToEx ?? null,
    chaosToEx: nextRates?.chaosToEx ?? prev?.chaosToEx ?? null,
    divToChaos: nextRates?.divToChaos ?? prev?.divToChaos ?? null,
    source: 'poe.ninja',
    updatedAt: new Date().toISOString()
  };

  fs.writeFileSync(RATE_FILE, JSON.stringify(out, null, 2) + '\n');
  console.log('Output:', out);
}

main();
