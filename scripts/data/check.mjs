// Refuses data that is missing or implausible, so a bad download never replaces good figures.
const within = (value, low, high) => Number.isFinite(value) && value >= low && value <= high;

/** Returns a list of problems. An empty list means the rates are safe to publish. */
export function checkRates(rates, today = new Date()) {
  const problems = [];
  for (const term of ['3m', '6m', '12m']) {
    const rows = rates.euribor[term] ?? [];
    if (rows.length < 100) problems.push(`Euribor ${term}: only ${rows.length} months`);
    if (rows.some(([period, value]) => !/^\d{4}-\d{2}$/.test(period) || !within(value, -2, 15))) problems.push(`Euribor ${term}: bad value`);
    const age = (today - new Date(`${rows.at(-1)?.[0]}-01`)) / 864e5;
    if (!(age < 100)) problems.push(`Euribor ${term}: last month is ${rows.at(-1)?.[0]}`);
  }
  if (!within(rates.keyRate?.value, -2, 15)) problems.push('Key rate: bad value');
  const mortgages = Object.entries(rates.mortgages);
  if (mortgages.length < 15 || !rates.mortgages.LT) problems.push(`Mortgages: only ${mortgages.length} countries`);
  for (const [code, { value }] of mortgages) if (!within(value, 0, 20)) problems.push(`Mortgage ${code}: bad value ${value}`);
  return problems;
}

export function checkCountries(countries) {
  const problems = [];
  if (countries.length < 25 || !countries.some(c => c.code === 'LT')) problems.push(`Countries: only ${countries.length}`);
  for (const c of countries) {
    if (!within(c.inflation, -2, 15)) problems.push(`${c.code}: bad inflation ${c.inflation}`);
    if (!within(c.lifeAt65, 10, 30)) problems.push(`${c.code}: bad life expectancy ${c.lifeAt65}`);
    if (!within(c.pension, 50, 10000)) problems.push(`${c.code}: bad pension ${c.pension}`);
  }
  return problems;
}
