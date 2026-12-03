import fs from 'node:fs';

const RATE_FILE = 'rates.json';
const LEAGUES = [
  'Runes of Aldur',
  'Forbidden Rites',
  'Standard'
];

function pos(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function extractLineValue(row) {
  if (!row || typeof row !== 'object') return null;
  for (const c of [row.primaryValue, row.chaosValue, row.value, row.exchangeRate, row.rate]) {
    const val = pos(c);
    if (val) return val;
  }
  return null;
}

function buildRates(divInChaos, exInChaos) {
  const d = pos(divInChaos);
  const e = pos(exInChaos);
  if (!d || !e) return null;

  return {
    divToEx: Number((d / e).toFixed(3)),
    chaosToEx: Number((1 / e).toFixed(3)),
    divToChaos: Number(d.toFixed(3))
  };
}

function parsePoE2Exchange(json) {
  const items = Array.isArray(json?.items) ? json.items : [];
  const lines = Array.isArray(json?.lines) ? json.lines : [];

  const nameToId = new Map();
  for (const it of items) {
    const name = String(it?.name || it?.text || '').trim();
    const id = it?.id ?? it?.currencyId;
    if (name && id !== undefined) nameToId.set(name, String(id));
  }

  const divId = nameToId.get('Divine Orb') || null;
  const exId = nameToId.get('Exalted Orb') || null;
  const chaosId = nameToId.get('Chaos Orb') || null;

  const idToVal = new Map();
  for (const row of lines) {
    const id = row?.id ?? row?.currencyId ?? row?.itemId;
    const val = extractLineValue(row);
    if (id !== undefined && val) idToVal.set(String(id), val);
  }

  const divRaw = divId ? idToVal.get(divId) : null;
  const exRaw = exId ? idToVal.get(exId) : null;
  const chaosRaw = chaosId ? idToVal.get(chaosId) : null;

  if (divRaw && exRaw) {
    const divInChaos = chaosRaw ? divRaw / chaosRaw : divRaw;
    const exInChaos = chaosRaw ? exRaw / chaosRaw : exRaw;
    return buildRates(divInChaos, exInChaos);
  }
  return null;
}

async function fetchLeagueRates(league) {
  const url = `https://poe.ninja/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=Currency`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }
    });
    console.log(`[${league}] Status:`, res.status);
    if (!res.ok) return null;
    const json = await res.json();
    return parsePoE2Exchange(json);
  } catch (err) {
    console.log(`[${league}] Fetch error:`, err?.message || String(err));
    return null;
  }
}

async function main() {
  let prev = {};
  try {
    prev = JSON.parse(fs.readFileSync(RATE_FILE, 'utf8'));
  } catch {}

  const leaguesData = { ...(prev.leagues || {}) };

  for (const league of LEAGUES) {
    const rates = await fetchLeagueRates(league);
    if (rates) {
      leaguesData[league] = rates;
      console.log(`Updated ${league}:`, rates);
    }
  }

  const defaultLeague = LEAGUES[0];
  const def = leaguesData[defaultLeague] || {
    divToEx: prev.divToEx ?? null,
    chaosToEx: prev.chaosToEx ?? null,
    divToChaos: prev.divToChaos ?? null
  };

  const out = {
    defaultLeague,
    divToEx: def.divToEx,
    chaosToEx: def.chaosToEx,
    divToChaos: def.divToChaos,
    leagues: leaguesData,
    source: 'poe.ninja',
    updatedAt: new Date().toISOString()
  };

  fs.writeFileSync(RATE_FILE, JSON.stringify(out, null, 2) + '\n');
  console.log('Output:', out);
}

main();
