// Small calculations on the published rates, shared by the home page and the loan page.
export const TERMS = { '3m': '3 months', '6m': '6 months', '12m': '12 months' };
export const TERM_NAMES = { '3m': '3-month Euribor', '6m': '6-month Euribor', '12m': '12-month Euribor' };
export const latest = (rates, term) => rates.euribor[term].at(-1);
export const highest = (rates, term) => rates.euribor[term].reduce((top, row) => (row[1] > top[1] ? row : top));

/** What banks in a country add to 6-month Euribor on average, judged from new home loans. */
export function typicalMargin(rates, country) {
  const loan = rates.mortgages[country];
  const euribor = loan && rates.euribor['6m'].find(([period]) => period === loan.period);
  return euribor ? Math.max(0, Number((loan.value - euribor[1]).toFixed(2))) : null;
}

/** Bank of Lithuania limits since 1 August 2026. */
export const LITHUANIA = { share: 0.5, testRate: 6, firstHome: 0.1, nextHome: 0.3 };

/** How much a bank in Lithuania may lend, and which limit decides. */
export function lithuanianLimit(largestLoan, { price, down, income, debts, months, rate, first }) {
  const testRate = Math.max(LITHUANIA.testRate, rate);
  const room = Math.max(0, income * LITHUANIA.share - debts);
  const byIncome = largestLoan(room, testRate, months);
  const needed = price * (first ? LITHUANIA.firstHome : LITHUANIA.nextHome);
  return { testRate, room, byIncome, needed, enoughIncome: price - down <= byIncome, enoughDown: down >= needed };
}
