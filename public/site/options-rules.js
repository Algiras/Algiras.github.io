/** What each choice holds for one share: `shares` owned, and one option bought (1) or sold (-1). */
export const CHOICES = {
  call: { shares: 0, side: 1, put: false },
  put: { shares: 0, side: 1, put: true },
  protect: { shares: 1, side: 1, put: true },
  covered: { shares: 1, side: -1, put: false },
  cashPut: { shares: 0, side: -1, put: true },
};

/** Profit and loss of an option position, worked out in blood/finance/sums.blood. */
export function openOptions(finance) {
  const position = v => {
    const { shares, side, put } = CHOICES[v.choice];
    return [shares, side, put, v.strike, v.spot, v.premium, v.contracts, v.size, v.fees, v.swing, v.rate, v.days];
  };
  return {
    /** Profit at each share price with `days` left. On the last day `days` is 0. */
    profits: (v, prices, days = 0) => [...finance.sums('positionProfits', [...position(v), ...prices.flatMap(at => [at, days])], prices.length)],

    /** `needed` is the money that leaves your account, or has to stay in it. `over` is how far the price is above the fair one. */
    outcome(v) {
      const [high, low, noTop, noBottom, even, rises, chance, needed, fair, over] = finance.sums('positionOutcome', position(v), 10);
      return { most: noTop ? Infinity : high, worst: noBottom ? -Infinity : low, even: even || null, rises: rises === 1, chance, needed, fair, over };
    },
  };
}
