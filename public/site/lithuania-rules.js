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
const JOBS = ['homeTax', 'buying', 'youngFamily', 'otherIncome', 'renting', 'shares', 'jobless', 'childcare', 'pay', 'selfEmployed', 'pensionFund', 'staffOptions', 'sick', 'receiving', 'car', 'oldAge', 'baby', 'leaving', 'properties'];

const code = (list, choice) => {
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

  const homeTax = (owners, others) => {
    const sum = key => owners.reduce((all, owner) => all + owner[key], 0);
    return {
      owners, mainTax: sum('mainTax'), otherTax: sum('otherTax'), total: sum('total'),
      bands: bands.map(([from, rate], i) => {
        const to = bands[i + 1]?.[0], taxed = others.reduce((all, value) => all + Math.max(0, Math.min(value, to ?? Infinity) - from), 0);
        return { from, to, rate, taxed, tax: taxed * rate / 100 };
      }),
    };
  };

  const rules = {
    incomeBands: data.incomeBands.map(([wages, rate]) => [wages * data.averageWage, rate]),

    /** Yearly tax for equal owners. An owner who is not registered in the main home has their part of it counted with the others. */
    homes({ main, others, owners, mainRate, registered = owners }) {
      const people = Array.from({ length: owners }, (_, i) => (i < registered ? [main / owners, others / owners] : [0, (main + others) / owners]));
      return homeTax(people.map(([home, rest]) => {
        const [mainTax, otherTax, total] = ask('homeTax', [home, rest, mainRate], 3);
        return { others: rest, mainTax, otherTax, total };
      }), people.map(([, rest]) => rest));
    },

    /**
     * The same for a list of properties. `owner` is me, partner, both or half (half is someone else's), `lives` who is registered there.
     * `parts` is the tax each property brings, `best` the least if everyone could register in any home they own.
     */
    properties(list, mainRate) {
      const out = ask('properties', [mainRate, ...list.flatMap(p => [p.value, code(WHO, p.owner), code(LIVES, p.lives)])], 12 + list.length);
      const owners = [0, 5].map(at => ({ others: out[at], mainTax: out[at + 1], otherTax: out[at + 2], total: out[at + 3] }));
      return { ...homeTax(owners, owners.map(o => o.others)), homes: [list[out[4]], list[out[9]]], best: out[10], unregistered: out[11], parts: [...out.slice(12)] };
    },

    /** Official costs of buying, with VAT on the notary's part. */
    buying({ price, loan, objects }) {
      const [sale, request, ownership, mortgage, mortgageRecord] = ask('buying', [price, loan, objects], 5);
      return { sale, request, ownership, mortgage, mortgageRecord, total: sale + request + ownership + mortgage + mortgageRecord };
    },

    /** What the state adds to a young family's first home loan, or 0 when the home costs too much. */
    youngFamily: ({ price, loan, children }) => ask('youngFamily', [price, loan, children], 1)[0],

    /** Income tax on a gain from property. `other` is other taxed income of the same year. */
    selling: ({ gain, other = 0 }) => ({ tax: ask('otherIncome', [gain, other], 1)[0] }),

    /** Yearly tax on rent of `rent` a month in all: taxed as income, or with a business licence for each home. */
    renting({ rent, homes, licence, other = 0 }) {
      const [income, plain, licensed] = ask('renting', [rent, homes, licence, other], 3);
      return { income, plain, licensed };
    },

    /** Tax on a year's gain from shares, sold outside an investment account or taken out of one. */
    shares({ gain, held, other = 0 }) {
      const [plain, account] = ask('shares', [gain, held === 'long', other], 2);
      return { plain, account };
    },

    /** Months of unemployment benefit. Close to pension age it lasts longer. */
    joblessMonths: extra => ask('jobless', [0, code(['none', 'near', 'service'], extra)], 4)[3],

    /** Monthly unemployment benefit in months 1 to 3, 4 to 6 and 7 to 9. */
    jobless: ({ pay }) => [...ask('jobless', [pay, 0], 4).slice(0, 3)],

    /** Childcare benefit month by month, from the end of maternity leave until the child is `until` months old. */
    childcare({ pay, otherPay, until, both, alone = false }) {
      const months = [];
      for (let age = 2; age < (both || alone ? until : until - 2); age++) {
        const [other, rate, gross, net] = ask('childcare', [pay, otherPay, until, age, !!alone], 4);
        months.push({ age, other: other === 1, rate, gross, net });
      }
      return { months, total: months.reduce((sum, m) => sum + m.net, 0) };
    },

    /** Monthly pay. The yearly income bands are spread evenly over the months. */
    pay({ gross, saving = false, children = 0, relief = 'usual' }) {
      const [allowance, tax, social, saved, net, childRefund, employer] = ask('pay', [gross, !!saving, children, code(RELIEF, relief)], 7);
      return { allowance, tax, social, saved, net, childRefund, childBenefit: children * data.pay.childBenefit, employer };
    },

    /** Individual activity over a year. `costs` in euros, or null for the flat 30%. */
    selfEmployed({ income, costs = null, saving = false, children = 0, covered = false }) {
      const [profit, tax, relief, social, health, kept] = ask('selfEmployed', [income, costs ?? -1, !!saving, children, !!covered], 6);
      return { profit, tax, relief, social, health, kept };
    },

    /**
     * The second-pillar pension fund. `own` is what you paid in from your salary, `state` what the state and Sodra added.
     * `stay` and `alone` are the values year by year of saving on in the fund, and of leaving and investing the same yourself.
     */
    pensionFund({ value, own, state, gross, years, annualReturn, oldAge }) {
      const [leave, ownMonthly, stateMonthly, part, pension, ...grown] = ask('pensionFund', [value, own, state, gross, annualReturn, !!oldAge], 7 + years * 2);
      return { leave, monthly: { own: ownMonthly, state: stateMonthly }, part, pension, stay: grown.filter((_, i) => i % 2 === 0), alone: grown.filter((_, i) => i % 2 === 1) };
    },

    /** Shares from an employer's options, taken and sold in one year: before 3 years have passed since the right was given, or after. */
    staffOptions({ shares, pays, worth, sells, gross }) {
      const [benefit, ...rest] = ask('staffOptions', [shares, pays, worth, sells, gross], 9);
      const way = ([job, social, sale, keep]) => ({ job, social, sale, keep });
      return { benefit, early: way(rest.slice(0, 4)), late: way(rest.slice(4)) };
    },

    /** Sick pay for `days` working days. The employer pays the first days, except when you care for someone. */
    sick({ pay, days, care, employerRate }) {
      const [byEmployer, bySodra, sodraDay, employer, sodra, employerNet, sodraNet, usual] = ask('sick', [pay, days, !!care, employerRate], 8);
      return { byEmployer, bySodra, sodraDay, employer, sodra, employerNet, sodraNet, usual };
    },

    /**
     * State old-age pension a month at today's amounts. `shift` is years taken after pension age, or before it when negative.
     * `later` is what an early pension becomes at pension age. Null without the shortest service.
     */
    oldAge({ years, units, more, gross, shift }) {
      const [enough, service, points, general, own, full, amount, later, topUp] = ask('oldAge', [years, units, more, gross, shift], 9);
      return enough ? { service, points, general, own, full, amount, later, topUp } : null;
    },

    /** Maternity and paternity pay and the birth grant. Days are working days, five a week. */
    baby({ mother, father, paternityDays, longer, children }) {
      const out = ask('baby', [mother, father, paternityDays, !!longer, children], 9);
      const [maternity, paternity] = [0, 4].map(at => ({ calendarDays: out[at], day: out[at + 1], gross: out[at + 2], net: out[at + 3] }));
      return { maternity, paternity, grant: out[8], total: maternity.net + paternity.net + out[8] };
    },

    /** What you are paid when a job ends, before tax. `reason` is an article of the Labour Code. */
    leaving({ pay, years, reason, agreed, unused }) {
      const [wages, severance, leave, sodra] = ask('leaving', [pay, years, Number(reason), agreed, unused], 4);
      return { wages, severance, leave, sodra, total: severance + leave + sodra };
    },

    /** Tax on the same property when inherited, and when received as a gift. */
    receiving({ value, close }) {
      const [inherited, gift] = ask('receiving', [value, !!close], 2);
      return { inherited, gift };
    },

    /** Registration tax for one car. */
    car: ({ co2, fuel }) => ask('car', [co2, code(['petrol', 'diesel', 'gas'], fuel)], 1)[0],
  };
  return rules;
}
