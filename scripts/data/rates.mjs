// Euribor, the ECB key rate and average new mortgage rates, from the European Central Bank.
const API = 'https://data-api.ecb.europa.eu/service/data/';
const MORTGAGE_COUNTRIES = ['LT', 'LV', 'EE', 'DE', 'FR', 'ES', 'IT', 'NL', 'FI', 'IE', 'PT', 'AT', 'BE', 'SK', 'SI', 'HR', 'CY', 'LU', 'MT', 'GR'];

/** Returns [{ key, period, value }] with the oldest first. */
async function series(key, count) {
  const response = await fetch(`${API}${key}?lastNObservations=${count}&detail=dataonly`, { headers: { Accept: 'text/csv' } });
  if (!response.ok) throw new Error(`${key}: HTTP ${response.status}`);
  const [header, ...lines] = (await response.text()).trim().split(/\r?\n/).map(line => line.split(','));
  const at = name => header.indexOf(name);
  return lines.map(cells => ({ key: cells[at('KEY')], period: cells[at('TIME_PERIOD')], value: Number(cells[at('OBS_VALUE')]) }));
}

const round = value => Number(value.toFixed(3));

export async function fetchRates() {
  const [euribor, key, mortgages] = await Promise.all([
    series('FM/M.U2.EUR.RT.MM.EURIBOR3MD_+EURIBOR6MD_+EURIBOR1YD_.HSTA', 120),
    series('FM/D.U2.EUR.4F.KR.DFR.LEV', 1),
    series(`MIR/M.${MORTGAGE_COUNTRIES.join('+')}.B.A2C.A.R.A.2250.EUR.N`, 1),
  ]);
  const history = code => euribor.filter(row => row.key.includes(code)).map(row => [row.period, round(row.value)]);
  return {
    euribor: { '3m': history('EURIBOR3MD_'), '6m': history('EURIBOR6MD_'), '12m': history('EURIBOR1YD_') },
    keyRate: { date: key[0].period, value: key[0].value },
    // Eurostat calls Greece EL; use its code so both files match.
    mortgages: Object.fromEntries(mortgages.map(row => [row.key.split('.')[2].replace('GR', 'EL'), { period: row.period, value: round(row.value) }])),
  };
}
