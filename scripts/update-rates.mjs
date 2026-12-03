import fs from 'node:fs';

const RATE_FILE = 'rates.json';
const URLS = [
  'https://poe.ninja/api/data/currencyoverview?league=Runes+of+Aldur&type=Currency',
  'https://poe.ninja/poe2/api/economy/exchange/current/overview?league=Runes+of+Aldur&type=Currency'
];

function loadExisting() {
  try {
    return JSON.parse(fs.readFileSync(RATE_FILE, 'utf8'));
  } catch {
    return { divToEx: null, chaosToEx: null, divToChaos: null };
  }
}

function extractFromLegacyLines(lines) {
  if (!Array.isArray(lines)) return null;
  let divToEx = null;
  let chaosToEx = null;
  for (const row of lines) {
    const name = String(row?.currencyTypeName || '');
    const chaosVal = Number(row?.chaosEquivalent);
    if (name === 'Divine Orb' && Number.isFinite(chaosVal) && chaosVal > 0) {
      divToEx = chaosVal;
    }
    if (name === 'Exalted Orb' && Number.isFinite(chaosVal) && chaosVal > 0) {
      chaosToEx = 1 / chaosVal;
    }
  }
  if (divToEx && chaosToEx) {
    return {
      divToEx: Number(divToEx.toFixed(3)),
      chaosToEx: Number(chaosToEx.toFixed(5)),
      divToChaos: Number((divToEx / chaosToEx).toFixed(3))
    };
  }
  return null;
}

async function main() {
  const prev = loadExisting();
  let next = null;

  for (const url of URLS) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'poe2-arb-sync' } });
      if (!res.ok) continue;
      const json = await res.json();
      next = extractFromLegacyLines(json?.lines);
      if (next) break;
    } catch {
      // 單一端點失敗時換下一個
    }
  }

  if (!next) {
    console.log('未抓到新匯率，保留既有 rates.json');
    if (!fs.existsSync(RATE_FILE)) {
      fs.writeFileSync(RATE_FILE, JSON.stringify({ ...prev, updatedAt: new Date().toISOString() }, null, 2) + '\n');
    }
    return;
  }

  const output = {
    ...next,
    source: 'poe.ninja',
    updatedAt: new Date().toISOString()
  };
  fs.writeFileSync(RATE_FILE, JSON.stringify(output, null, 2) + '\n');
  console.log('已更新 rates.json:', output);
}

main();
