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

/** Lithuanian taxes and fees. `rules` is data/lithuania.json, `banded` comes from the finance module. */
export function openRules(rules, banded) {
  const { averageWage, minimumWage, notary, register, pay } = rules;
  const incomeBands = rules.incomeBands.map(([wages, rate]) => [wages * averageWage, rate]);
  const incomeTax = amount => banded(amount, incomeBands);
  const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

  // Relief for children shrinks when a year's income is under 12 minimum wages.
  const childRelief = (children, income) => children * pay.childAllowance * rules.incomeBands[0][1] / 100 * Math.min(1, income / (minimumWage * 12));

  // Income outside a job or business: a lower rate first, then the general bands.
  const otherIncomeTax = (amount, other = 0) => {
    const taxed = Math.max(0, amount), low = Math.min(taxed, rules.otherIncome.upTo * averageWage);
    const atLow = low * rules.otherIncome.rate / 100;
    // The part taxed at the low rate still counts towards the yearly income that sets the other rates.
    return { low, atLow, tax: atLow + Math.max(0, incomeTax(taxed + other) - incomeTax(low) - incomeTax(other)) };
  };

  const rulesFor = {
    incomeBands,

    /** Yearly tax on homes for `people`, each with the value of their part of a main home and of all other homes. */
    homeTax(people, mainRate) {
      const owners = people.map(({ main, others }) => {
        const mainTax = Math.max(0, main - rules.homes.mainFree) * mainRate / 100, otherTax = banded(others, rules.homes.bands), total = mainTax + otherTax;
        return { others, mainTax, otherTax, total: total <= rules.homes.notCharged ? 0 : total };
      });
      const sum = pick => owners.reduce((all, owner) => all + pick(owner), 0);
      const bands = rules.homes.bands.map(([from, rate], i, all) => {
        const taxed = sum(({ others }) => Math.max(0, Math.min(others, all[i + 1]?.[0] ?? Infinity) - from));
        return { from, to: all[i + 1]?.[0], rate, taxed, tax: taxed * rate / 100 };
      });
      return { owners, mainTax: sum(o => o.mainTax), otherTax: sum(o => o.otherTax), total: sum(o => o.total), bands };
    },

    /** The same for equal owners. An owner who is not registered in the main home has their part of it counted with the others. */
    homes: ({ main, others, owners, mainRate, registered = owners }) => rulesFor.homeTax(
      Array.from({ length: owners }, (_, i) => (i < registered ? { main: main / owners, others: others / owners } : { main: 0, others: (main + others) / owners })), mainRate),

    /**
     * The same for a list of properties. `owner` is me, partner, both or half (half is someone else's), `lives` who is registered there.
     * `parts` is the tax each property brings, `best` the least if everyone could register in any home they own.
     */
    properties(list, mainRate) {
      const part = (p, who) => p.value * ({ me: [1, 0], partner: [0, 1], both: [0.5, 0.5], half: [0.5, 0] }[p.owner][who]);
      const person = (who, home) => ({ main: home ? part(home, who) : 0, others: list.reduce((sum, p) => sum + (p === home ? 0 : part(p, who)), 0) });
      const homeOf = who => list.find(p => part(p, who) > 0 && (p.lives === 'both' || p.lives === ['me', 'partner'][who]));
      const homes = [0, 1].map(homeOf), tax = rulesFor.homeTax([0, 1].map(who => person(who, homes[who])), mainRate);
      const parts = list.map(p => tax.owners.reduce((sum, owner, who) => sum + (!owner.total ? 0 : p === homes[who] ? owner.mainTax : owner.others ? owner.otherTax * part(p, who) / owner.others : 0), 0));
      const least = who => Math.min(...[undefined, ...list].map(home => rulesFor.homeTax([person(who, home)], mainRate).total));
      return { ...tax, homes, parts, best: least(0) + least(1), unregistered: rulesFor.homeTax([0, 1].map(who => person(who)), mainRate).total };
    },

    /** Official costs of buying, with VAT on the notary's part. */
    buying({ price, loan, objects }) {
      const vat = 1 + rules.vat / 100, { sale, mortgage } = notary;
      const costs = { sale: clamp(price * sale.percent / 100, sale.min, sale.max) * vat, request: notary.request * vat, ownership: register.ownership * objects, mortgage: 0, mortgageRecord: 0 };
      if (loan > 0) {
        costs.mortgage = clamp(price * mortgage.percent / 100, mortgage.min, price <= mortgage.smallUpTo ? mortgage.smallMax : mortgage.max) * vat;
        costs.mortgageRecord = register.mortgage;
      }
      return { ...costs, total: Object.values(costs).reduce((a, b) => a + b, 0) };
    },

    /** What the state adds to a young family's first home loan, or 0 when the home costs too much. */
    youngFamily({ price, loan, children }) {
      const r = rules.youngFamily;
      return price > r.maxPrice ? 0 : Math.min(loan, r.maxLoan) * r.percent[Math.min(children, r.percent.length - 1)] / 100;
    },

    /** Income tax on a gain from property. `other` is other taxed income of the same year. */
    selling: ({ gain, other }) => otherIncomeTax(gain, other),

    /** Yearly tax on rent of `rent` a month in all: taxed as income, or with a business licence for each home. */
    renting({ rent, homes, licence, other }) {
      const income = rent * 12;
      return { income, plain: otherIncomeTax(income, other).tax, licensed: licence * homes + otherIncomeTax(income - rules.rent.licenceUpTo, other).tax };
    },

    /** Tax on a year's gain from shares, sold outside an investment account or taken out of one. */
    shares({ gain, held, other }) {
      const taxed = Math.max(0, gain - rules.shares.free);
      return { plain: held === 'long' ? taxed * rules.otherIncome.rate / 100 : otherIncomeTax(taxed, other).tax, account: Math.max(0, gain) * rules.shares.account / 100 };
    },

    /** Months of unemployment benefit. Close to pension age it lasts longer. */
    joblessMonths: extra => rules.jobless.months + (extra === 'none' ? 0 : rules.jobless.nearPension) + (extra === 'service' ? rules.jobless.longService : 0),

    /** Monthly unemployment benefit in months 1 to 3, 4 to 6 and 7 to 9. */
    jobless({ pay: average }) {
      const r = rules.jobless;
      return r.steps.map(rate => clamp(minimumWage * r.fixed / 100 + average * rate / 100, r.min, r.max));
    },

    /** Childcare benefit month by month, from the end of maternity leave until the child is `until` months old. */
    childcare({ pay: carer, otherPay, until, both, alone = false }) {
      const r = rules.childcare, start = 2, months = [];
      for (let age = start; age < (both || alone ? until : until - 2); age++) {
        const last = age >= until - 2, other = last && !alone, rate = last || age < start + 2 ? r.own : until === 18 ? r.short : r.long[age < 12 ? 0 : 1];
        const gross = clamp((other ? otherPay : carer) * rate / 100, r.min, 2 * r.wage * rate / 100);
        months.push({ age, other, rate, gross, net: gross * (1 - (r.tax + r.health) / 100) });
      }
      return { months, total: months.reduce((sum, m) => sum + m.net, 0) };
    },

    /** Monthly pay. The yearly income bands are spread evenly over the months. */
    pay({ gross, saving = false, children = 0, relief = 'usual' }) {
      const usual = clamp(pay.allowance - pay.taper * Math.max(0, gross - minimumWage), 0, pay.allowance);
      const allowance = Math.min(gross, { usual, second: 0, ...pay.disability }[relief]);
      const tax = incomeTax((gross - allowance) * 12) / 12;
      const social = gross * (pay.pension + pay.sickness + pay.maternity + pay.health) / 100;
      const saved = saving ? gross * pay.pensionSaving / 100 : 0;
      const childRefund = Math.min(tax * 12, childRelief(children, gross * 12));
      return { allowance, tax, social, saved, net: gross - tax - social - saved, childRefund, childBenefit: children * pay.childBenefit, employer: gross * (1 + pay.employer.reduce((a, b) => a + b, 0) / 100) };
    },

    /** Individual activity over a year. `costs` in euros, or null for the flat 30%. */
    selfEmployed({ income, costs = null, saving = false, children = 0, covered = false }) {
      const r = rules.selfEmployed;
      const profit = Math.max(0, income - (costs ?? income * 0.3));
      const credit = profit > r.creditEnd ? 0 : profit * (r.credit - r.credit * Math.max(0, profit - r.creditFull) / (r.creditEnd - r.creditFull));
      const before = profit > r.creditEnd ? incomeTax(profit) : profit * rules.incomeBands[0][1] / 100 - credit;
      const relief = Math.min(before, childRelief(children, profit)), tax = before - relief;
      const base = profit * r.base / 100;
      const social = Math.min(base, r.cap * averageWage) * (pay.pension + pay.sickness + pay.maternity + (saving ? pay.pensionSaving : 0)) / 100;
      const health = Math.max(base, covered ? 0 : minimumWage * 12) * pay.health / 100;
      return { profit, tax, relief, social, health, kept: income - (costs ?? 0) - tax - social - health };
    },

    /**
     * The second-pillar pension fund. `own` is what you paid in from your salary, `state` what the state and Sodra added.
     * `stay` and `alone` are the values year by year of saving on in the fund, and of leaving and investing the same yourself.
     */
    pensionFund({ value, own, state, gross, years, annualReturn, oldAge }) {
      const f = rules.pensionFund, leave = Math.max(0, value - state), growth = (1 + annualReturn / 100) ** (1 / 12);
      const monthly = { own: gross * pay.pensionSaving / 100, state: f.stateRate / 100 * f.stateWage };
      const grow = (start, add) => {
        const values = [start];
        for (let month = 1, now = start; month <= years * 12; month++) {
          now = now * growth + add;
          if (month % 12 === 0) values.push(now);
        }
        return values;
      };
      return {
        leave, monthly,
        part: Math.min(value * f.part / 100, own) * (oldAge ? 1 : 1 - f.partFee / 100),
        pension: Math.min(state, value) / (averageWage * 12 * pay.pension / 100) * f.unitValue,
        stay: grow(value, monthly.own + monthly.state), alone: grow(leave, monthly.own),
      };
    },

    /** Shares from an employer's options, taken and sold in one year: before 3 years have passed since the right was given, or after. */
    staffOptions({ shares, pays, worth, sells, gross }) {
      const benefit = Math.max(0, worth - pays) * shares, { free } = rules.shares;
      const now = rulesFor.pay({ gross }), then = rulesFor.pay({ gross: gross + benefit / 12 });
      // Above 60 average wages a year only the health contribution goes on.
      const insured = Math.min(benefit, Math.max(0, rules.incomeBands[2][0] * averageWage - gross * 12));
      const job = (then.tax - now.tax) * 12, social = (insured * (pay.pension + pay.sickness + pay.maternity) + benefit * pay.health) / 100;
      // A taxed benefit raises what the shares count as having cost.
      const early = { job, social, sale: otherIncomeTax(Math.max(0, sells - Math.max(worth, pays)) * shares - free).tax };
      const late = { job: 0, social: 0, sale: Math.max(0, (sells - pays) * shares - free) * rules.otherIncome.rate / 100 };
      const keep = way => (sells - pays) * shares - way.job - way.social - way.sale;
      return { benefit, early: { ...early, keep: keep(early) }, late: { ...late, keep: keep(late) } };
    },

    /** Sick pay for `days` working days. The employer pays the first days, except when you care for someone. */
    sick({ pay: average, days, care, employerRate }) {
      const r = rules.sick, daily = average / r.days, rate = care ? r.care : r.own;
      const byEmployer = care ? 0 : Math.min(days, r.employerDays), bySodra = days - byEmployer;
      const sodraDay = clamp(daily * rate / 100, r.min, 2 * rules.childcare.wage / r.days * rate / 100);
      const employer = byEmployer * daily * employerRate / 100, sodra = bySodra * sodraDay;
      return {
        byEmployer, bySodra, sodraDay, employer, sodra,
        employerNet: employer * (1 - r.tax / 100), sodraNet: sodra * (1 - (r.tax + r.health) / 100),
        usual: rulesFor.pay({ gross: average }).net / r.days * days,
      };
    },

    /**
     * State old-age pension a month at today's amounts. `shift` is years taken after pension age, or before it when negative.
     * `later` is what an early pension becomes at pension age. Null without the shortest service.
     */
    oldAge({ years, units, more, gross, shift }) {
      const r = rules.oldAge, service = years + more, points = units + more * Math.min(r.maxUnits, gross / averageWage);
      if (service < r.minYears) return null;
      const general = r.base * Math.max(1, service / r.required), own = points * rules.pensionFund.unitValue, full = general + own;
      const cut = 1 + shift * 12 * r.early / 100, forgiven = shift >= -r.forgivenYears && service >= r.forgivenService;
      const amount = full * (shift < 0 ? cut : 1 + Math.min(r.lateMax, shift * r.late) / 100), later = shift < 0 && forgiven ? full : amount;
      const topUp = Math.max(0, r.floor - later) * Math.min(1, service / r.required);
      return { service, points, general, own, full, amount, later, topUp };
    },

    /** Maternity and paternity pay and the birth grant. Days are working days, five a week. */
    baby({ mother, father, paternityDays, longer, children }) {
      const r = rules.baby, daily = rules.sick.days, least = rules.childcare.min / daily, keep = 1 - (rules.childcare.tax + rules.childcare.health) / 100;
      const part = (pay, calendarDays, most = Infinity) => {
        const days = calendarDays * 5 / 7, day = clamp(pay / daily * r.rate / 100, least, most), gross = day * days;
        return { calendarDays, day, gross, net: gross * keep };
      };
      const maternity = part(mother, r.maternityDays + (longer || children > 1 ? r.longerDays : 0));
      const paternity = part(father, paternityDays, 2 * rules.childcare.wage / daily * r.rate / 100), grant = r.grant * children;
      return { maternity, paternity, grant, total: maternity.net + paternity.net + grant };
    },

    /** What you are paid when a job ends, before tax. `reason` is an article of the Labour Code. */
    leaving({ pay: average, years, reason, agreed, unused }) {
      const r = rules.leaving, short = years < 1;
      const wages = { 54: agreed, 55: 0, 56: short ? 1 : 2, 57: short ? 0.5 : 2, 58: 0, 59: 6, 62: short ? 0.5 : 2, 69: years > 2 ? 1 : 0 }[reason];
      const months = r.longService.reduce((best, [from, count]) => (years >= from ? count : best), 0);
      const severance = wages * average, leave = unused * average / rules.sick.days;
      const sodra = ['57', '62'].includes(String(reason)) ? months * average * rules.baby.rate / 100 : 0;
      return { wages, severance, leave, sodra, total: severance + leave + sodra };
    },

    /** Tax on the same property when inherited, and when received as a gift. */
    receiving({ value, close }) {
      const r = rules.inheritance, counted = value * r.part / 100;
      if (close) return { inherited: 0, gift: 0 };
      return { inherited: Math.max(0, counted - r.free) * (counted > r.upTo ? r.high : r.low) / 100, gift: otherIncomeTax(value - rules.gifts.free).tax };
    },

    /** Registration tax for one car. */
    car({ co2, fuel }) {
      const { free, last, step } = rules.car;
      return co2 <= free ? 0 : step[fuel] * Math.ceil((Math.min(co2, last + 1) - free) / 10);
    },
  };
  return rulesFor;
}
