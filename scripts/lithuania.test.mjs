import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { openFinance } from '../public/site/finance.js';
import { AMOUNTS } from '../public/site/amounts.js';
import { build } from './amounts.mjs';
import { openRules, upgradeHomes } from '../public/site/lithuania-rules.js';

const read = path => readFileSync(new URL(`../public/site/${path}`, import.meta.url));
const finance = await openFinance(new Uint8Array(read('wasm/finance.wasm')));
const data = JSON.parse(read('data/lithuania.json'));
const rules = openRules(data, finance);
// The tax authority's examples use the wages of 2026.
const rules2026 = openRules({ ...data, averageWage: 2312.15, minimumWage: 1153 }, finance);
const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

test('property tax: the examples of the tax authority', () => {
  const ask = values => rules.homes({ main: 0, others: 0, owners: 1, mainRate: 0.1, ...values }).total;
  near(ask({ main: 250000, others: 100000 }), 100);
  near(ask({ others: 500000 }), 1700);
  near(ask({ main: 450000 }), 0);
  near(ask({ main: 500000 }), 50);
  near(ask({ others: 100000, owners: 2 }), 0);
  near(ask({ main: 900000, owners: 2 }), 0);
  const { bands, otherTax } = rules.homes({ main: 0, others: 1500000, owners: 1, mainRate: 0.1 });
  near(bands.reduce((sum, b) => sum + b.tax, 0), otherTax);
});

test('selling: the examples of the tax authority', () => {
  near(rules2026.selling({ gain: 160000 }).tax, 27745.8 * 0.15 + 55491.6 * 0.2 + 55491.6 * 0.25 + 21271 * 0.32);
  near(rules2026.selling({ gain: 100000, other: 19000 }).tax + 19000 * 0.2, 27745.8 * 0.15 + 55491.6 * 0.2 + 35762.6 * 0.25);
  assert.equal(rules.selling({ gain: -5000 }).tax, 0);
});

test('selling: two owners each get the lower rate', () => {
  near(rules.selling({ gain: 30000 }).tax * 2, 60000 * 0.15);
  assert.ok(rules.selling({ gain: 60000 }).tax > 9000);
});

test('pay: the minimum wage leaves 902 €, as the ministry says', () => {
  assert.equal(Math.floor(rules.pay({ gross: 1245 }).net), 902);
  assert.equal(rules.pay({ gross: 3000 }).allowance, 0);
  near(rules.pay({ gross: 2000, children: 2 }).childRefund, 417.6);
});

test('self-employment: the examples of the tax authority', () => {
  near(rules.selfEmployed({ income: 30000, costs: 0 }).tax, 3500);
  near(rules.selfEmployed({ income: 45000, costs: 0 }).tax, 9000);
  near(rules.selfEmployed({ income: 20000, costs: 0 }).tax, 1000);
  near(rules.selfEmployed({ income: 1000 }).health, 1245 * 12 * 0.0698);
});

test('buying: notary limits', () => {
  near(rules.buying({ price: 10000, loan: 0, objects: 1 }).sale, 76 * 1.21);
  near(rules.buying({ price: 5000000, loan: 1, objects: 1 }).sale, 5000 * 1.21);
  near(rules.buying({ price: 150000, loan: 1, objects: 1 }).mortgage, 190 * 1.21);
  near(rules.buying({ price: 300000, loan: 1, objects: 1 }).mortgage, 360 * 1.21);
});

test('car: the published table of 2026', () => {
  for (const [co2, diesel, petrol, gas] of [[130, 0, 0, 0], [131, 43.26, 21.63, 19.47], [140, 43.26, 21.63, 19.47], [141, 86.52, 43.26, 38.93], [200, 302.82, 151.41, 136.27], [300, 735.42, 367.71, 330.94], [301, 778.68, 389.34, 350.41], [400, 778.68, 389.34, 350.41]]) {
    near(rules.car({ co2, fuel: 'diesel' }), diesel); near(rules.car({ co2, fuel: 'petrol' }), petrol); near(rules.car({ co2, fuel: 'gas' }), gas);
  }
});

// "Mokesčių įstatymų pakeitimai nuo 2026-01-01", the tax authority's own list of changes. Page numbers are theirs.
test('income tax: examples from the list of changes', () => {
  // Page 10: two salaries, 48,000 together, all at 20%.
  near(rules2026.pay({ gross: 4000 }).tax * 12, 48000 * 0.2);
  // Page 15: 20,000 from individual activity and a gain of 70,000 from property.
  near(rules2026.selling({ gain: 70000, other: 20000 }).tax, 27745.8 * 0.15 + 35491.6 * 0.2 + 6762.6 * 0.25);
  near(rules2026.selfEmployed({ income: 20000, costs: 0 }).tax, 20000 * 0.05);
  // Page 17: 60,000 that is neither a salary nor individual activity is taxed the same way as a gain.
  near(rules2026.selling({ gain: 60000 }).tax, 27745.8 * 0.15 + 32254.2 * 0.2);
  // Page 22: no tax-free amount from 2,677.49 a month.
  near(rules2026.pay({ gross: 1153 }).allowance, 747);
  near(rules2026.pay({ gross: 2677.49 }).allowance, 0);
  assert.ok(rules2026.pay({ gross: 2670 }).allowance > 0);
});

// Income tax law, articles 18-2 (parts 10 and 11) and 20 (part 11), in force from 2027.
test('child relief: 208.80 € a child, less when income is under 12 minimum wages', () => {
  near(rules.pay({ gross: 3000, children: 1 }).childRefund, 208.8);
  near(rules.pay({ gross: 1245 * 0.9, children: 1 }).childRefund, 208.8 * 0.9);
  const relief = (income, children) => rules.selfEmployed({ income, costs: 0 }).tax - rules.selfEmployed({ income, costs: 0, children }).tax;
  near(relief(30000, 1), 208.8);
  near(relief(45000, 2), 417.6);
  near(relief(1245 * 6, 1), 104.4);
  assert.equal(rules.selfEmployed({ income: 5000, costs: 0, children: 10 }).tax, 0);
});

// Sodra, "Jau kaupiu", updated 2026-12-29.
test('pension fund: the 2027 figures and limits of Sodra', () => {
  const ask = values => rules.pensionFund({ value: 20000, own: 9000, state: 4000, gross: 1245, years: 0, annualReturn: 0, oldAge: false, ...values });
  near(ask({}).monthly.own, 37.35);
  near(ask({}).monthly.state, 36.3);
  near(ask({ state: 2639.18 }).pension, 9.03);
  near(ask({}).leave, 16000);
  near(ask({}).part, 5000 * 0.97);
  near(ask({ oldAge: true }).part, 5000);
  near(ask({ own: 3000 }).part, 3000 * 0.97);
  assert.equal(ask({ value: 3000 }).leave, 0);
});

test('pension fund: staying against leaving', () => {
  const r = rules.pensionFund({ value: 20000, own: 9000, state: 4000, gross: 2000, years: 1, annualReturn: 0, oldAge: false });
  near(r.stay.at(-1), 20000 + 12 * (60 + 36.3), 0.1);
  near(r.alone.at(-1), 16000 + 12 * 60);
  near(rules.pensionFund({ value: 10000, own: 0, state: 0, gross: 0, years: 1, annualReturn: 5, oldAge: false }).alone.at(-1), 10500);
});

// Sodra, 2026-12-30: "Sodros" išmokos 2027 metais.
test('unemployment benefit: the 2027 example and limits of Sodra', () => {
  const steps = [861.75, 711.75, 561.75];
  rules.jobless({ pay: 1500 }).steps.forEach((amount, i) => near(amount, steps[i]));
  rules.jobless({ pay: 100 }).steps.forEach(amount => near(amount, 390));
  near(rules.jobless({ pay: 9000 }).steps[0], 1765.51);
});

// Sodra, "Vaiko priežiūros išmoka": its examples, and the highest amounts for the first quarter of 2027.
test('childcare benefit: the examples and limits of Sodra', () => {
  const ask = values => rules.childcare({ pay: 2000, otherPay: 2000, until: 24, both: true, ...values }).months;
  const months = ask({});
  // Sodra's example of 30% of 2,000 € shows 600 €, which is under the lowest benefit of 2027 that it states elsewhere.
  assert.deepEqual([2, 4, 12, 22].map(age => months.find(m => m.age === age).gross), [1560, 900, 624, 1560]);
  near(ask({ pay: 3000 })[10].gross, 900);
  near(ask({ pay: 78.58 * 20.9 })[0].gross, 1281.01);
  const top = until => ask({ pay: 20000, until }).map(m => m.gross);
  near(top(24)[0], 4129.32); near(top(24)[2], 2382.3); near(top(24)[10], 1588.2); near(top(18)[2], 3176.4);
  near(ask({ pay: 500 })[0].gross, 624);
  near(months[0].net, 1560 * 0.79);
  // Months the other parent does not take are lost.
  assert.equal(ask({ until: 18 }).length, 16);
  assert.equal(ask({ until: 18, both: false }).length, 14);
});

// Income tax law, article 6, parts 2, 3 and 5; the tax authority gives the same bands for rent.
test('rent: 15% up to 12 average wages, or a fixed price up to 50,000 €', () => {
  const ask = values => rules.renting({ rent: 500, homes: 1, licence: 400, other: 0, ...values });
  near(ask({}).plain, 900); near(ask({}).licensed, 400);
  near(rules2026.renting({ rent: 5000, homes: 1, licence: 400, other: 0 }).plain, 27745.8 * 0.15 + 32254.2 * 0.2);
  near(ask({ rent: 5000, homes: 2 }).licensed, 800 + 10000 * 0.15);
});

// Tax authority: "Kaip apmokestinamos finansinių priemonių pardavimo pajamos?", and article 12-1 on the account.
test('shares: the 500 € exemption, the 5-year rule and the investment account', () => {
  const ask = (gain, held = 'short', other = 0) => rules.shares({ gain, held, other });
  near(ask(500).plain, 0); near(ask(500).account, 75);
  near(ask(10500).plain, 1500); near(ask(10000).account, 1500);
  near(ask(100500).plain, 30265.8 * 0.15 + 60531.6 * 0.2 + 9202.6 * 0.25);
  near(ask(100500, 'long').plain, 15000);
  assert.deepEqual([ask(-100).plain, ask(-100).account], [0, 0]);
  // The tax authority's example: 2,400 € put in, 2,500 € taken out, so 100 € is taxed.
  near(ask(2500 - 2400).account, 15);
});

// Tax authority: "Pajamų, gautų natūra, pripažinimas", and its commentary on article 17, part 1, point 58.
test('employer options: free of job taxes after 3 years, taxed as pay before', () => {
  const ask = values => rules.staffOptions({ shares: 10, pays: 0, worth: 100, sells: 100, gross: 2500, ...values });
  near(ask({}).benefit, 1000); near(ask({ pays: 20 }).benefit, 800);
  const given = ask({ shares: 60, worth: 10, sells: 10 });
  near(given.benefit, 600); near(given.late.job + given.late.social, 0);
  // Above the allowance, 20% income tax and 19.5% contributions. The allowance also shrinks by 49 cents for each euro.
  near(given.early.job, 600 * 0.2 + 600 * 0.49 * 0.2); near(given.early.social, 600 * 0.195);
  // Free shares cost 0 € after 3 years, and their market price when the benefit was taxed.
  near(ask({ sells: 150 }).late.sale, (1500 - 500) * 0.15); near(ask({ sells: 150 }).early.sale, 0); near(ask({ sells: 200 }).early.sale, 500 * 0.15);
  // The 15% has no upper limit after 3 years.
  near(ask({ shares: 10000, sells: 100 }).late.sale, 999500 * 0.15);
  // Contributions other than health stop at 60 average wages a year.
  near(ask({ shares: 10000, gross: 20000 }).early.social, 1000000 * 0.0698);
  near(ask({ pays: 100, worth: 50, sells: 50 }).early.sale, 0);
});

// Sodra: "Susirgau", with the lowest and highest amounts for the first quarter of 2027.
test('sick pay: the published limits for a day, and who pays which days', () => {
  const ask = values => rules.sick({ pay: 2000, days: 10, care: false, employerRate: 62.06, ...values });
  near(ask({ pay: 9000 }).sodraDay, 156.45); near(ask({ pay: 9000, care: true }).sodraDay, 166.23); near(ask({ pay: 100 }).sodraDay, 14.67);
  near(ask({}).employer, 2 * 2000 / 21 * 0.6206); near(ask({}).sodra, 8 * 2000 / 21 * 0.6206);
  near(ask({}).employerNet, ask({}).employer * 0.85); near(ask({}).sodraNet, ask({}).sodra * 0.79);
  assert.equal(ask({ days: 1 }).bySodra, 0); assert.equal(ask({ care: true }).byEmployer, 0);
});

// Tax authority: property worth 30,000 € from an uncle costs 900 €; gifts of 3,000 € and 6,000 € are taxed on 500 € and 3,500 €.
test('inheritance and gifts: the official examples', () => {
  const ask = (value, close = false) => rules.receiving({ value, close });
  near(ask(30000).inherited, 900); near(ask(4286).inherited, 0);
  near(ask(3000).gift, 75); near(ask(6000).gift, 525); near(ask(2500).gift, 0);
  near(ask(300000).inherited, 20700);
  assert.deepEqual([ask(900000, true).inherited, ask(900000, true).gift], [0, 0]);
});

// Tax authority, questions 1, 3, 5 and 6 on the tax on homes.
test('property tax: a home counts as the main one only for owners registered there', () => {
  const ask = values => rules.homes({ main: 250000, others: 0, owners: 1, mainRate: 0.1, ...values }).total;
  near(ask({}), 0);
  near(ask({ registered: 0 }), 150000 * 0.002 + 50000 * 0.004);
  near(ask({ others: 100000, registered: 0 }), ask({ main: 0, others: 350000 }));
  near(ask({ owners: 2 }), 0);
  near(ask({ owners: 2, registered: 1 }), 75000 * 0.002);
  near(ask({ owners: 2, registered: 0 }), 2 * 75000 * 0.002);
  const { bands, otherTax } = rules.homes({ main: 300000, others: 200000, owners: 2, mainRate: 0.1, registered: 1 });
  near(bands.reduce((sum, b) => sum + b.tax, 0), otherTax);
});

// Ministry of Social Security: support for young families buying a first home.
test('young family support: up to 13,050 €', () => {
  const ask = values => rules.youngFamily({ price: 100000, loan: 87000, children: 0, ...values });
  near(ask({}), 8700); near(ask({ children: 1 }), 8700); near(ask({ children: 2 }), 10875); near(ask({ children: 4, loan: 100000 }), 13050);
  assert.equal(ask({ price: 120001 }), 0);
});

// Income tax law, article 20, part 6.
test('pay: disability, and a second job without the tax-free amount', () => {
  near(rules.pay({ gross: 3000, relief: 'severe' }).tax, (3000 - 1127) * 0.2);
  near(rules.pay({ gross: 3000, relief: 'moderate' }).tax, (3000 - 1057) * 0.2);
  near(rules.pay({ gross: 500, relief: 'severe' }).tax, 0);
  near(rules.pay({ gross: 500, relief: 'second' }).tax, 100);
});

// Sodra, "Vykdau individualią veiklą".
test('self-employment: the yearly limit, and health cover paid elsewhere', () => {
  const ask = values => rules.selfEmployed({ income: 300000, costs: 0, ...values });
  near(ask({}).social, 13578.25); near(ask({ saving: true }).social, 16831.82);
  near(ask({ income: 1000, covered: true }).health, 900 * 0.0698);
});

test('unemployment benefit: longer close to pension age', () => {
  assert.deepEqual(['none', 'near', 'service'].map(near => rules.jobless({ pay: 1500, near }).months), [9, 11, 15]);
});

test('childcare: a parent alone also gets the last two months', () => {
  const { months } = rules.childcare({ pay: 2000, otherPay: 0, until: 18, both: false, alone: true });
  assert.equal(months.length, 16);
  near(months.at(-1).gross, 1560);
  assert.equal(months.at(-1).other, false);
});

// Sodra: "Kitąmet pensijos didės" and "Senatvės pensija". Each person's required service is that of the year they retired.
test('old-age pension: the examples of Sodra', () => {
  const ask = (required, values) => openRules({ ...data, oldAge: { ...data.oldAge, required } }, finance).oldAge({ years: 35, units: 35, more: 0, gross: 0, shift: 0, ...values });
  near(ask(34, { years: 33, units: 32 }).amount, 646.64);
  near(ask(30.5, { years: 42, units: 40 }).amount, 853.74);
  assert.equal(ask(35, { years: 14 }), null);
  const plain = ask(35, {}).amount;
  near(ask(35, { shift: 1 }).amount, plain * 1.08); near(ask(35, { shift: 5 }).amount, plain * 1.4);
  near(ask(35, { shift: -1 }).amount, plain * (1 - 0.0384)); near(ask(35, { shift: -1 }).later, plain * (1 - 0.0384));
  const long = ask(35, { years: 42, shift: -3 });
  near(long.later, long.full);
  // 420 € is topped up by 68 with full service, and by 54.40 with 28 of 35 years.
  const units = (420 - 357.68) / 9.03;
  near(ask(35, { units }).topUp, 68); near(ask(35, { years: 28, units }).topUp, 54.4);
  near(ask(35, { more: 2, gross: data.averageWage * 9 }).points, 45);
});

// Sodra, "Laukiuosi", "Tėvystės išmoka" and the limits of 2027.
test('maternity and paternity pay: rate, length and limits', () => {
  const ask = values => rules.baby({ mother: 2100, father: 2100, paternityDays: 30, longer: false, children: 1, ...values });
  near(ask({}).maternity.gross, 100 * 0.7758 * 90);
  near(ask({ children: 2 }).maternity.gross, 100 * 0.7758 * 100); assert.equal(ask({ longer: true }).maternity.calendarDays, 140);
  near(ask({ father: 20000 }).paternity.day * 21, 4107.09);
  near(ask({ mother: 100 }).maternity.day, 29.71);
  near(ask({}).maternity.net, ask({}).maternity.gross * 0.79);
  assert.equal(ask({ children: 2 }).grant, 2184);
});

// Labour Code, articles 54 to 69, and the example of Sodra for the long-service payment.
test('leaving a job: severance, unused leave and the long-service payment', () => {
  const ask = values => rules.leaving({ pay: 1500, years: 15, reason: '57', agreed: 0, unused: 0, ...values });
  near(ask({}).sodra, 2327.4); near(ask({}).severance, 3000); near(ask({ years: 0.5 }).severance, 750);
  near(ask({ years: 4 }).sodra, 0); near(ask({ years: 5 }).sodra, 1163.7); near(ask({ years: 20 }).sodra, 3491.1);
  near(ask({ reason: '56' }).severance, 3000); assert.equal(ask({ reason: '56' }).sodra, 0);
  near(ask({ reason: '54', agreed: 3 }).severance, 4500); near(ask({ reason: '59' }).severance, 9000);
  assert.equal(ask({ reason: '55' }).total, 0); near(ask({ reason: '69' }).severance, 1500); assert.equal(ask({ reason: '69', years: 2 }).severance, 0);
  near(ask({ reason: '55', unused: 21 }).total, 1500);
});

test('property tax: a list of properties gives the same as the simple sums', () => {
  const ask = (...list) => rules.properties(list.map(([value, owner, lives]) => ({ value, owner, lives })), 0.1);
  near(ask([250000, 'me', 'me'], [100000, 'me', 'none']).total, 100);
  near(ask([250000, 'me', 'none']).total, 500); near(ask([250000, 'me', 'none']).best, 0);
  near(ask([250000, 'both', 'me']).total, 150); near(ask([250000, 'both', 'both']).total, 0);
  // Question 4: each spouse is registered in a home of their own.
  near(ask([250000, 'me', 'me'], [200000, 'partner', 'partner']).total, 0);
  // Living in a home someone else owns does not help.
  near(ask([250000, 'me', 'partner']).total, 500);
  near(ask([300000, 'half', 'none']).total, 200);
  const mixed = ask([500000, 'me', 'me'], [120000, 'both', 'none'], [90000, 'partner', 'none'], [400000, 'me', 'none']);
  near(mixed.parts.reduce((a, b) => a + b, 0), mixed.total);
  near(mixed.total, rules.homes({ main: 500000, others: 460000, owners: 1, mainRate: 0.1 }).total + rules.homes({ main: 0, others: 150000, owners: 1, mainRate: 0.1 }).total);
  assert.ok(mixed.best <= mixed.total && mixed.total <= mixed.unregistered);
});

test('links and numbers from the older home tax form still work', () => {
  assert.deepEqual(upgradeHomes({ main: '180000', others: '120000', owners: '2', mainRate: '0.2' }), { name1: 'Our home', value1: '180000', owner1: 'both', lives1: 'both', name2: 'Other homes', value2: '120000', owner2: 'both', lives2: 'none', count: 2, mainRate: '0.2' });
  assert.equal(upgradeHomes({ others: 5 }).lives1, 'none');
  assert.equal(upgradeHomes({ value1: '1', value3: '2' }).count, 3);
  assert.deepEqual(upgradeHomes({}), {});
});

test('Blood gets every official amount, in the order its code expects', () => {
  assert.equal(readFileSync(new URL('../blood/finance/amounts.blood', import.meta.url), 'utf8'), build(), 'run node scripts/amounts.mjs');
  const leaves = (value, path = []) => (typeof value === 'number' ? [path.join('.')] : value && typeof value === 'object' ? Object.entries(value).flatMap(([key, part]) => leaves(part, [...path, key])) : []);
  const shownOnly = ['year', 'car.year', 'homes.mainRate'];
  assert.deepEqual(leaves(data).filter(path => !AMOUNTS.includes(path) && !shownOnly.includes(path)), []);
});
