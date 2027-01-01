import { listAmounts } from './amounts.js';

/** The home tax form used to ask for one main home and the sum of all others. Turns that into a list of properties. */
export function upgradeHomes(values) {
  if ('value1' in values || !('main' in values || 'others' in values)) {
    const rows = Object.keys(values).map(name => Number(name.match(/^value(\d)$/)?.[1] ?? 0));
    return rows.length && !('count' in values) ? { ...values, count: Math.max(1, ...rows) } : values;
  }
  const { main = 0, others = 0, owners = 1, mainRate } = values, both = Number(owners) === 2;
  const list = [...(main > 0 ? [['Our home', main, both ? 'both' : 'me', both ? 'both' : 'me']] : []), ...(others > 0 ? [['Other homes', others, both ? 'both' : 'me', 'none']] : [])];
  if (!list.length) list.push(['Our home', 0, 'me', 'me']);
  return { ...Object.assign({}, ...list.map(([name, value, owner, lives], i) => ({ [`name${i + 1}`]: name, [`value${i + 1}`]: value, [`owner${i + 1}`]: owner, [`lives${i + 1}`]: lives }))), count: list.length, ...(mainRate === undefined ? {} : { mainRate }) };
}

const WHO = ['me', 'partner', 'both', 'half'], LIVES = ['none', 'me', 'partner', 'both'], RELIEF = ['usual', 'second', 'severe', 'moderate'];
const JOBS = ['homeTax', 'buying', 'youngFamily', 'otherIncome', 'renting', 'shares', 'jobless', 'childcare', 'pay', 'selfEmployed', 'pensionFund', 'staffOptions', 'sick', 'receiving', 'car', 'oldAge', 'baby', 'leaving', 'properties', 'sale'];

export const code = (list, choice) => {
  if (!list.includes(choice)) throw new Error(`Choose one of: ${list.join(', ')}.`);
  return list.indexOf(choice);
};

/**
 * Lithuanian taxes, fees and benefits. `data` is data/lithuania.json and `finance` the opened finance module.
 * The sums are in blood/finance/lithuania.blood. This names what goes in and what comes out.
 */
export function openRules(data, finance) {
  const amounts = Float64Array.from(listAmounts(data));
  const ask = (job, entered, size) => finance.lithuania(JOBS.indexOf(job), amounts, entered, size);
  const { bands } = data.homes;

  // Blood gives the value in each band and then the tax on it.
  const inBands = out => bands.map(([from, rate], i) => ({ from, to: bands[i + 1]?.[0], rate, taxed: out[i], tax: out[bands.length + i] }));

  const rules = {
    incomeBands: data.incomeBands.map(([wages, rate]) => [wages * data.averageWage, rate]),

    /** Yearly tax for equal owners. An owner who is not registered in the main home has their part of it counted with the others. */
    homes({ main, others, owners, mainRate, registered = owners }) {
      const [mainTax, otherTax, total, ...rest] = ask('homeTax', [main, others, mainRate, owners, registered], 3 + bands.length * 2);
      return { mainTax, otherTax, total, bands: inBands(rest) };
    },

    /**
     * The same for a list of properties. `owner` is me, partner, both or half (half is someone else's), `lives` who is registered there.
     * `parts` is the tax each property brings, `best` the least if everyone could register in any home they own.
     */
    properties(list, mainRate) {
      const out = ask('properties', [mainRate, ...list.flatMap(p => [p.value, code(WHO, p.owner), code(LIVES, p.lives)])], 17 + list.length + bands.length * 2);
      const [mainTax, otherTax, total, monthly, worth, ...rest] = out.slice(12 + list.length);
      return { mainTax, otherTax, total, monthly, worth, bands: inBands(rest), homes: [list[out[4]], list[out[9]]], best: out[10], unregistered: out[11], parts: [...out.slice(12, 12 + list.length)] };
    },

    /** Official costs of buying, with VAT on the notary's part. */
    buying({ price, loan, objects, other = 0 }) {
      const [sale, request, ownership, mortgage, mortgageRecord, total, own, fees, ready, share] = ask('buying', [price, loan, objects, other], 10);
      return { sale, request, ownership, mortgage, mortgageRecord, total, own, fees, ready, share };
    },

    /** What the state adds to a young family's first home loan, or 0 when the home costs too much. */
    youngFamily: ({ price, loan, children }) => ask('youngFamily', [price, loan, children], 1)[0],

    /** Income tax on a gain from property for owners in equal shares. `other` is other taxed income of the same year. */
    selling({ gain, other = 0, owners = 1 }) {
      const [tax, low] = ask('otherIncome', [gain, other, owners], 2);
      return { tax, low };
    },

    /** A whole sale. `free` is a sale without tax. */
    sale({ bought, sold, costs, other = 0, owners = 1, free = false }) {
      const [gain, tax, after, share] = ask('sale', [bought, sold, costs, other, owners, free], 4);
      return { gain, tax, after, share };
    },

    /** Yearly tax on rent of `rent` a month in all: taxed as income, or with a business licence for each home. */
    renting({ rent, homes, licence, other = 0 }) {
      const [income, plain, licensed, best, saved, kept, monthly] = ask('renting', [rent, homes, licence, other], 7);
      return { income, plain, licensed, best, saved, kept, monthly };
    },

    /** Tax on a year's gain from shares, sold outside an investment account or taken out of one. */
    shares({ gain, held, other = 0 }) {
      const [plain, account, best, saved, kept, keptPlain] = ask('shares', [gain, held === 'long', other], 6);
      return { plain, account, best, saved, kept, keptPlain };
    },

    /** Monthly unemployment benefit in months 1 to 3, 4 to 6 and after. `near` is none, near pension age, or service for long service too. */
    jobless({ pay, near = 'none' }) {
      const out = ask('jobless', [pay, code(['none', 'near', 'service'], near)], 6);
      return { steps: [...out.slice(0, 3)], months: out[3], total: out[4], share: out[5] };
    },

    /** Childcare benefit month by month, from the end of maternity leave until the child is `until` months old. */
    childcare({ pay, otherPay, until, both, alone = false }) {
      const [count, total, ...rest] = ask('childcare', [pay, otherPay, until, !!both, !!alone], 2 + until * 5);
      const months = Array.from({ length: count }, (_, i) => {
        const [age, other, rate, gross, net] = rest.slice(i * 5);
        return { age, other: other === 1, rate, gross, net };
      });
      return { months, total };
    },

    /** Monthly pay. The yearly income bands are spread evenly over the months. */
    pay({ gross, saving = false, children = 0, relief = 'usual' }) {
      const [allowance, tax, social, saved, net, childRefund, employer, share, fromRaise, childBenefit] = ask('pay', [gross, !!saving, children, code(RELIEF, relief)], 10);
      return { allowance, tax, social, saved, net, childRefund, childBenefit, employer, share, fromRaise };
    },

    /** Individual activity over a year. `costs` in euros, or null for the flat 30%. */
    selfEmployed({ income, costs = null, saving = false, children = 0, covered = false }) {
      const [profit, tax, relief, social, health, kept, paid, share, monthly, insurance] = ask('selfEmployed', [income, costs ?? -1, !!saving, children, !!covered], 10);
      return { profit, tax, relief, social, health, kept, paid, share, monthly, insurance };
    },

    /**
     * The second-pillar pension fund. `own` is what you paid in from your salary, `state` what the state and Sodra added.
     * `stay` and `alone` are the values year by year of saving on in the fund, and of leaving and investing the same yourself.
     */
    pensionFund({ value, own, state, gross, years, annualReturn, oldAge }) {
      const [leave, ownMonthly, stateMonthly, part, pension, toSodra, more, pensionYears, ...grown] = ask('pensionFund', [value, own, state, gross, annualReturn, !!oldAge], 10 + years * 2);
      return { leave, monthly: { own: ownMonthly, state: stateMonthly }, part, pension, toSodra, more, pensionYears, stay: grown.filter((_, i) => i % 2 === 0), alone: grown.filter((_, i) => i % 2 === 1) };
    },

    /** Shares from an employer's options, taken and sold in one year: before 3 years have passed since the right was given, or after. */
    staffOptions({ shares, pays, worth, sells, gross }) {
      const [benefit, ...rest] = ask('staffOptions', [shares, pays, worth, sells, gross], 12);
      const way = ([job, social, sale, keep]) => ({ job, social, sale, keep });
      return { benefit, early: way(rest.slice(0, 4)), late: way(rest.slice(4, 8)), better: rest[8], gain: rest[9], cost: rest[10] };
    },

    /** Sick pay for `days` working days. The employer pays the first days, except when you care for someone. */
    sick({ pay, days, care, employerRate }) {
      const [byEmployer, bySodra, sodraDay, employer, sodra, employerNet, sodraNet, usual, net, lost, gross, most] = ask('sick', [pay, days, !!care, employerRate], 12);
      return { byEmployer, bySodra, sodraDay, employer, sodra, employerNet, sodraNet, usual, net, lost, gross, most };
    },

    /**
     * State old-age pension a month at today's amounts. `shift` is years taken after pension age, or before it when negative.
     * `later` is what an early pension becomes at pension age. Null without the shortest service.
     */
    oldAge({ years, units, more, gross, shift }) {
      const [enough, service, points, general, own, full, amount, later, topUp, missing] = ask('oldAge', [years, units, more, gross, shift], 10);
      return enough ? { service, points, general, own, full, amount, later, topUp, missing } : null;
    },

    /** Maternity and paternity pay and the birth grant. Days are working days, five a week. */
    baby({ mother, father, paternityDays, longer, children }) {
      const out = ask('baby', [mother, father, paternityDays, !!longer, children], 12);
      const [maternity, paternity] = [0, 4].map(at => ({ calendarDays: out[at], day: out[at + 1], gross: out[at + 2], net: out[at + 3] }));
      return { maternity, paternity, grant: out[8], total: out[9], fatherShare: out[10], childBenefit: out[11] };
    },

    /** What you are paid when a job ends, before tax. `reason` is an article of the Labour Code. */
    leaving({ pay, years, reason, agreed, unused }) {
      const [wages, severance, leave, sodra, total, employer] = ask('leaving', [pay, years, Number(reason), agreed, unused], 6);
      return { wages, severance, leave, sodra, total, employer };
    },

    /** Tax on the same property when inherited, and when received as a gift. */
    receiving({ value, close }) {
      const [inherited, gift, difference, keptInherited, keptGift] = ask('receiving', [value, !!close], 5);
      return { inherited, gift, difference, keptInherited, keptGift };
    },

    /** Registration tax for one car. */
    car: ({ co2, fuel }) => ask('car', [co2, code(['petrol', 'diesel', 'gas'], fuel)], 1)[0],
  };
  return rules;
}
