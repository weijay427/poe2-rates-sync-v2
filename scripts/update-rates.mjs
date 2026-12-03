import fs from 'node:fs';

const RATE_FILE = 'rates.json';
const LEAGUE = 'Runes of Aldur';

const ENDPOINTS = [
  `https://poe.ninja/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(LEAGUE)}&type=Currency`,
  `https://poe.ninja/api/data/currencyoverview?league=${encodeURIComponent(LEAGUE)}&type=Currency`
];

function loadExisting() {
  try {
    return JSON.parse(fs.readFileSync(RATE_FILE, 'utf8'));
  } catch {
    return { divToEx: null, chaosToEx: null, divToChaos: null };
  }
}

function toPosNum(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function calcRates(divInChaos, exInChaos) {
  const divC = toPosNum(divInChaos);
  const exC = toPosNum(exInChaos);
  if (!divC || !exC) return null;

  const chaosToEx = exC < 1 ? exC : 1 / exC;
  const divToEx = divC;
  const divToChaos = divToEx / chaosToEx;

  return {
    divToEx: Number(divToEx.toFixed(3)),
    chaosToEx: Number(chaosToEx.toFixed(5)),
    divToChaos: Number(divToChaos.toFixed(3))
  };
}

function parseResponse(json) {
  if (!json || typeof json !== 'object') return null;

  if (Array.isArray(json.lines)) {
    let divC = null;
    let exC = null;
    for (const row of json.lines) {
      const name = String(row?.currencyTypeName || '').trim();
      const val = toPosNum(row?.chaosEquivalent);
      if (!val) continue;
      if (name === 'Divine Orb') divC = val;
      if (name === 'Exalted Orb') exC = val;
    }
    const r = calcRates(divC, exC);
    if (r) return r;
  }

  const items = Array.isArray(json.items) ? json.items : [];
  const rates = json.rates && typeof json.rates === 'object' ? json.rates : null;
  const idToName = new Map();

  for (const it of items) {
    const id = it?.id ?? it?.currencyId;
    const name = String(it?.name || it?.text || it?.currencyTypeName || '').trim();
    if (id !== undefined && name) idToName.set(String(id), name);
  }

  let divId = null;
  let exId = null;
  let chaosId = null;

  for (const [id, name] of idToName.entries()) {
    if (name === 'Divine Orb') divId = id;
    if (name === 'Exalted Orb') exId = id;
    if (name === 'Chaos Orb') chaosId = id;
  }

  if (rates && chaosId) {
    const cVal = toPosNum(rates[chaosId]?.primaryValue ?? rates[chaosId]?.value ?? rates[chaosId]);
    const dVal = divId ? toPosNum(rates[divId]?.primaryValue ?? rates[divId]?.value ?? rates[divId]) : null;
    const eVal = exId ? toPosNum(rates[exId]?.primaryValue ?? rates[exId]?.value ?? rates[exId]) : null;

    if (dVal && eVal) {
      const divInChaos = cVal ? dVal / cVal : dVal;
      const exInChaos = cVal ? eVal / cVal : eVal;
      const r = calcRates(divInChaos, exInChaos);
      if (r) return r;
    }
  }

  return null;
}

async function run() {
  const prev = loadExisting();
  let parsed = null;

  for (const url of ENDPOINTS) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; poe2-arb-sync/1.0)',
          'Accept': 'application/json'
        }
      });
      console.log('Endpoint:', url, 'Status:', res.status);
      if (!res.ok) continue;
      const json = await res.json();
      parsed = parseResponse(json);
      if (parsed) break;
      console.log('Top keys:', Object.keys(json));
    } catch (err) {
      console.log('Fetch error:', err?.message || String(err));
    }
  }

  const next = {
    divToEx: parsed?.divToEx ?? prev?.divToEx ?? null,
    chaosToEx: parsed?.chaosToEx ?? prev?.chaosToEx ?? null,
    divToChaos: parsed?.divToChaos ?? prev?.divToChaos
