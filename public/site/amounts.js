/** The order in which the amounts of data/lithuania.json go to Blood. `node scripts/amounts.mjs` writes the same order into the Blood code. */
export const AMOUNTS = [
  'averageWage', 'minimumWage', 'vat', 'incomeBands.0.0', 'incomeBands.1.0', 'incomeBands.2.0', 'incomeBands.0.1', 'incomeBands.1.1', 'incomeBands.2.1', 'otherIncome.upTo', 'otherIncome.rate',
  'homes.mainFree', 'homes.notCharged', ...[0, 1].flatMap(part => [0, 1, 2, 3, 4, 5].map(i => `homes.bands.${i}.${part}`)),
  'notary.sale.percent', 'notary.sale.min', 'notary.sale.max', 'notary.mortgage.percent', 'notary.mortgage.min', 'notary.mortgage.smallUpTo', 'notary.mortgage.smallMax', 'notary.mortgage.max', 'notary.request', 'register.ownership', 'register.mortgage',
  'youngFamily.maxPrice', 'youngFamily.maxLoan', 'youngFamily.percent.0', 'youngFamily.percent.1', 'youngFamily.percent.2', 'youngFamily.percent.3',
  'pay.allowance', 'pay.taper', 'pay.childAllowance', 'pay.childBenefit', 'pay.pension', 'pay.sickness', 'pay.maternity', 'pay.health', 'pay.pensionSaving', 'pay.employer.0', 'pay.employer.1', 'pay.employer.2', 'pay.employer.3', 'pay.disability.severe', 'pay.disability.moderate',
  'pensionFund.stateRate', 'pensionFund.stateWage', 'pensionFund.unitValue', 'pensionFund.part', 'pensionFund.partFee',
  'selfEmployed.base', 'selfEmployed.creditFull', 'selfEmployed.creditEnd', 'selfEmployed.credit', 'selfEmployed.cap', 'rent.licenceUpTo', 'shares.free', 'shares.account',
  'jobless.fixed', 'jobless.steps.0', 'jobless.steps.1', 'jobless.steps.2', 'jobless.min', 'jobless.max', 'jobless.months', 'jobless.nearPension', 'jobless.longService',
  'childcare.wage', 'childcare.min', 'childcare.own', 'childcare.short', 'childcare.long.0', 'childcare.long.1', 'childcare.tax', 'childcare.health',
  'sick.days', 'sick.employerDays', 'sick.own', 'sick.care', 'sick.min', 'sick.tax', 'sick.health',
  'inheritance.part', 'inheritance.free', 'inheritance.upTo', 'inheritance.low', 'inheritance.high', 'gifts.free', 'car.free', 'car.last', 'car.step.petrol', 'car.step.diesel', 'car.step.gas',
  'oldAge.base', 'oldAge.minYears', 'oldAge.required', 'oldAge.maxUnits', 'oldAge.late', 'oldAge.lateMax', 'oldAge.early', 'oldAge.forgivenYears', 'oldAge.forgivenService', 'oldAge.floor',
  'baby.rate', 'baby.maternityDays', 'baby.longerDays', 'baby.grant', 'leaving.longService.0.0', 'leaving.longService.1.0', 'leaving.longService.2.0', 'leaving.longService.0.1', 'leaving.longService.1.1', 'leaving.longService.2.1',
];

/** The amounts as one list of numbers. Fails loudly when one is missing. */
export const listAmounts = data => AMOUNTS.map(path => {
  const value = path.split('.').reduce((part, key) => part?.[key], data);
  if (typeof value !== 'number') throw new Error(`No amount for ${path}`);
  return value;
});
