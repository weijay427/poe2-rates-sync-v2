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

function round(val, digits) {
  return Number(val.toFixed(digits));
}

function buildRatesFromPairs(exInChaos, divInChaos) {
  if (!Number.isFinite(exInChaos) || exInChaos <= 0) return null;
  if (!Number.isFinite(divInChaos) || divInChaos <= 0) return null;

  // 若端點回傳的是「1 Chaos 等於幾個 Exalted」，直接用；若回傳「1 Exalted 等於幾個 Chaos」，轉成 Chaos per Exalted
  // 實務上 PoE2 中 Exalted 價值通常低於 Chaos，或依實際數值判斷
  const chaosToEx = exInChaos < 1 ? exInChaos : 1 / exInChaos;
  const divToEx = divInChaos;
  const divToChaos = divToEx / chaosToEx;

  return {
    divToEx: round(divToEx, 3),
    chaosToEx: round(chaosToEx, 5),
    divToChaos: round(divToChaos, 3)
  };
}

function parseLegacyOverview(json) {
  const lines = json?.lines;
  if (!Array.isArray(lines)) return null;

  let divChaos = null;
  let exChaos = null;

  for (const row of lines) {
    const name = String(row?.currencyTypeName || '').trim();
    const chaosVal = Number(row?.chaosEquivalent);
    if (!Number.isFinite(chaosVal) || chaosVal <= 0) continue;

    if (name === 'Divine Orb') divChaos = chaosVal;
    if (name === 'Exalted Orb') exChaos = chaosVal;
  }

  if (divChaos && exChaos) {
    return buildRatesFromPairs(exChaos, divChaos);
  }
  return null;
}

function parsePoE2ExchangeOverview(json) {
  if (!json || typeof json !== 'object') return null;

  const items = Array.isArray(json.items) ? json.items : [];
  const rates = json.rates && typeof json.rates === 'object' ? json.rates : null;

  // 建立 id -> 名稱對應表
  const idToName = new Map();
  for (const it of items) {
    const id = it?.id ?? it?.currencyId;
    const name = String(it?.name || it?.text || it?.currencyTypeName || '').trim();
    if (id !== undefined && name) {
      idToName.set(String(id), name);
    }
  }

  let divId = null;
  let exId = null;
  let chaosId = null;

  for (const [id, name] of idToName.entries()) {
    if (name === 'Divine Orb') divId = id;
    if (name === 'Exalted Orb') exId = id;
    if (name === 'Chaos Orb') chaosId = id;
  }

  // 情況 A：有 rates 物件，以 Chaos (chaosId) 為基準換算
  if (rates && chaosId) {
    const chaosRow = rates[chaosId];
    const divRow = divId ? rates[divId] : null;
    const exRow = exId ? rates[exId] : null;

    // 常見結構：rates[targetId] 存的是「1 targetId
