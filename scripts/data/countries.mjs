// Prices, life expectancy and pensions by country, from Eurostat.
const API = 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/';
const GEO = ['LT', 'LV', 'EE', 'PL', 'DE', 'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'FI', 'FR', 'EL', 'HU', 'IE', 'IT', 'LU', 'MT', 'NL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'NO', 'CH'];

/** Returns { country: { year: value } } for a query that fixes everything but place and time. */
async function series(dataset, filters, since) {
  const query = new URLSearchParams({ format: 'JSON', lang: 'EN', sinceTimePeriod: since, ...filters });
  for (const geo of GEO) query.append('geo', geo);
  const response = await fetch(`${API}${dataset}?${query}`);
  if (!response.ok) throw new Error(`${dataset}: HTTP ${response.status}`);
  const data = await response.json();
  data.id.forEach((id, i) => {
    if (id !== 'geo' && id !== 'time' && data.size[i] !== 1) throw new Error(`${dataset}: choose one ${id}`);
  });
  const geo = data.dimension.geo.category, time = data.dimension.time.category;
  const years = Object.entries(time.index), out = {};
  if (data.id.indexOf('time') !== data.id.length - 1) throw new Error(`${dataset}: unexpected order`);
  for (const [code, g] of Object.entries(geo.index)) {
    out[code] = { name: geo.label[code], values: {} };
    for (const [year, t] of years) {
      const value = data.value[g * years.length + t];
      if (value !== undefined) out[code].values[year] = value;
    }
  }
  return out;
}

/** Returns one record per country. */
export async function fetchCountries() {
const latest = values => Object.keys(values).sort().at(-1);
const [prices, lifespan, people, spending] = await Promise.all([
  series('prc_hicp_aind', { unit: 'RCH_A_AVG', coicop: 'CP00' }, '2006'),
  series('demo_mlexpec', { sex: 'T', age: 'Y65' }, '2020'),
  series('spr_pns_ben', { spdepm: 'TOTAL', spdepb: 'OLD', sex: 'T', unit: 'PER' }, '2018'),
  series('spr_exp_pens', { spdepm: 'TOTAL', spdepb: 'OLD', unit: 'MIO_EUR' }, '2018'),
]);

const countries = GEO.map(code => {
  const rates = Object.entries(prices[code]?.values ?? {}).slice(-20);
  const inflation = rates.length === 20 ? (rates.reduce((p, [, r]) => p * (1 + r / 100), 1) ** (1 / 20) - 1) * 100 : null;
  const lifeYear = latest(lifespan[code]?.values ?? {});
  const year = Object.keys(spending[code]?.values ?? {}).filter(y => people[code]?.values[y]).sort().at(-1);
  return {
    code,
    name: prices[code]?.name ?? code,
    inflation: inflation && Number(inflation.toFixed(1)),
    inflationYears: rates.length ? `${rates[0][0]}–${rates.at(-1)[0]}` : null,
    lifeAt65: lifeYear ? lifespan[code].values[lifeYear] : null,
    lifeYear: lifeYear ?? null,
    pension: year ? Math.round((spending[code].values[year] * 1e6) / people[code].values[year] / 12) : null,
    pensionYear: year ?? null,
  };
});
return countries;
}
