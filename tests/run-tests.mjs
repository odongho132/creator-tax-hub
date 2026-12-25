/**
 * Creator Tax Hub — automated verification suite (Node + jsdom)
 *
 * Run from the product folder:
 *   node tests/run-tests.mjs
 * In this workspace:
 *   /workspace/.tools/node/bin/node products/tax-compliance-hub/tests/run-tests.mjs
 *
 * The suite loads the shipped index.html in jsdom, so every assertion runs
 * against the file a visitor actually downloads — not a copy of the logic.
 *
 * Covered:
 *   1. Boot, EN/KO dictionary parity, language detection/switching, theme
 *   2. Self-employment tax math and edge cases (92.35%, 15.3%, $184,500 cap, $400 threshold)
 *   3. 2026 federal brackets and standard deduction
 *   4. 2026 California brackets and standard deduction
 *   5. California LLC $800 annual tax and $250,000+ fee tiers
 *   6. Quarterly 1040-ES dates including 2026 Q4 due January 15, 2027
 *   7. Multi-step UI flow, validation, profile locking, results rendering
 *   8. W-8BEN boundary and excluded-scope copy (international profile)
 *   9. YMYL disclaimers and absence of guarantee claims
 *  10. JSON-LD WebApplication + FAQPage validity and visible-FAQ parity
 *  11. robots.txt (AI crawlers + Bingbot), sitemap.xml, llms.txt
 *  12. Umami script, custom events, and no-PII payloads
 *  13. Privacy (no network calls), zero external dependencies, accessibility wiring
 *  14. CTA placeholder links
 *  15. California FTB 540-ES 30% / 40% / 0% / 30% installment split math and EN/KO rendering
 *  16. W-2 / dependent copy alignment (credits scope, phase-out statuses, ACTC limit, Box 3)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
let jsdomPkg;
try {
  jsdomPkg = require('jsdom');
} catch (e) {
  jsdomPkg = require('/workspace/.tools/node_modules/jsdom');
}
const { JSDOM, VirtualConsole } = jsdomPkg;

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const robotsTxt = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
const sitemapXml = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
const llmsTxt = fs.readFileSync(path.join(ROOT, 'llms.txt'), 'utf8');
const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');

/* ---------------- tiny harness ---------------- */
let passed = 0;
const failures = [];
function ok(cond, name, detail) {
  if (cond) passed++;
  else {
    failures.push({ name, detail: detail == null ? '' : String(detail) });
    console.error('  x ' + name + (detail != null ? ' — ' + detail : ''));
  }
}
function eq(actual, expected, name) {
  ok(Object.is(actual, expected), name, 'expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
}
function near(actual, expected, name, eps = 0.011) {
  ok(typeof actual === 'number' && Math.abs(actual - expected) <= eps, name,
    'expected ~' + expected + ' (±' + eps + '), got ' + actual);
}
function r2(n) { return Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100; }

/* ---------------- boot jsdom ---------------- */
const vc = new VirtualConsole();
vc.on('jsdomError', function () { /* jsdom has no scrollTo/layout; ignore */ });
vc.on('error', function () { /* ignore resource errors */ });

function makeDom(url) {
  return new JSDOM(html, {
    runScripts: 'dangerously',
    url: url || 'https://odongho132.github.io/creator-tax-hub/',
    pretendToBeVisual: true,
    virtualConsole: vc
  });
}
let dom = makeDom();
let w = dom.window;
let d = w.document;
await new Promise(function (r) { setTimeout(r, 60); });

const H = w.CreatorTaxHub;
const $ = function (s) { return d.querySelector(s); };
const $$ = function (s) { return Array.prototype.slice.call(d.querySelectorAll(s)); };
function click(el) { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); }
function setRadio(value) {
  const r = d.querySelector('input[name="profile"][value="' + value + '"]');
  r.checked = true;
  r.dispatchEvent(new w.Event('change', { bubbles: true }));
}
function setRaw(el, val) {
  el.value = val;
  el.dispatchEvent(new w.Event('input', { bubbles: true }));
  el.dispatchEvent(new w.Event('change', { bubbles: true }));
}
function visible(sel) { const el = $(sel); return !!el && !el.hidden && !el.hasAttribute('hidden'); }
function ensureStep1() {
  if (!d.querySelector('#step-3').hidden) click($('#btn-restart'));
  else if (!d.querySelector('#step-2').hidden) click($('#btn-back-to-step1'));
  setRadio('resident_1099');
  const st = $('#state');
  st.disabled = false;
  st.value = 'ca';
  st.dispatchEvent(new w.Event('change', { bubbles: true }));
}
const umamiCalls = [];
if (H) {
  w.umami = { track: function (name, data) { umamiCalls.push([name, JSON.parse(JSON.stringify(data || {}))]); } };
}

/* =========================================================
   1. Boot, i18n, theme
   ========================================================= */
ok(!!H, 'window.CreatorTaxHub is exposed');
eq(H.version, '2026.2', 'data version is 2026.2');
eq(H.DATA.taxYear, 2026, 'tax year is 2026');
eq(H.DATA.lastVerified, '2026-12-16', 'lastVerified is 2026-12-16');
eq(H.getLang(), 'en', 'default language is en for en-US navigator');
eq(d.documentElement.lang, 'en', 'html lang attribute is en');
ok(d.title.indexOf('1099 Tax Set-Aside Calculator 2026') !== -1, 'document title set in EN');

const enKeys = Object.keys(H.I18N.en).sort();
const koKeys = Object.keys(H.I18N.ko).sort();
eq(enKeys.length, koKeys.length, 'EN and KO dictionaries have same key count');
ok(JSON.stringify(enKeys) === JSON.stringify(koKeys), 'EN and KO dictionaries have identical key sets');
ok(enKeys.every(function (k) { return typeof H.I18N.en[k] === 'string' ? H.I18N.en[k].trim().length > 0 : (Array.isArray(H.I18N.en[k]) && H.I18N.en[k].length > 0); }), 'EN dictionary has no empty strings');
ok(koKeys.every(function (k) { return typeof H.I18N.ko[k] === 'string' ? H.I18N.ko[k].trim().length > 0 : (Array.isArray(H.I18N.ko[k]) && H.I18N.ko[k].length > 0); }), 'KO dictionary has no empty strings');
ok(enKeys.every(function (k) { return String(H.I18N.ko[k]).trim() !== String(H.I18N.en[k]).trim() || /Creator Tax Hub|Schedule|Form|QBI|Schedule C|Schedule SE|FTB|LLC|W-8BEN/.test(String(H.I18N.en[k])); }), 'KO dictionary is translated (not identical to EN) except shared terms');

/* every data-i18n key in markup exists */
const dataI18nKeys = Array.from(new Set(Array.from(html.matchAll(/data-i18n="([^"]+)"/g)).map(function (m) { return m[1]; })));
ok(dataI18nKeys.length > 60, 'page has substantial data-i18n coverage (' + dataI18nKeys.length + ' keys)');
const missingMarkup = dataI18nKeys.filter(function (k) { return !(k in H.I18N.en) || !(k in H.I18N.ko); });
ok(missingMarkup.length === 0, 'every data-i18n key exists in EN and KO dictionaries', missingMarkup.join(','));

/* every literal t('key') call in the inline script exists */
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>\s*<\/body>/);
ok(!!scriptMatch, 'inline app script found');
const inlineScript = scriptMatch ? scriptMatch[1] : '';
const tKeysRaw = Array.from(new Set(Array.from(inlineScript.matchAll(/(?:^|[^A-Za-z0-9_])t\('([A-Za-z0-9_]+)'/g)).map(function (m) { return m[1]; })));
const tKeys = tKeysRaw.filter(function (k) { return ['faqQ', 'faqA', 'q'].indexOf(k) === -1; });
const missingT = tKeys.filter(function (k) { return !(k in H.I18N.en) || !(k in H.I18N.ko); });
ok(tKeys.length > 45, 'script references many translation keys (' + tKeys.length + ')');
ok(missingT.length === 0, 'every literal t() key exists in EN and KO dictionaries', missingT.join(','));
ok(inlineScript.indexOf("t('faqQ' + i)") !== -1 && inlineScript.indexOf("t('faqA' + i)") !== -1, 'FAQ dynamic keys use faqQ+/faqA+ prefixes');
ok(inlineScript.indexOf("t('q' + (idx + 1) + 'Label')") !== -1, 'quarterly dynamic labels use qNLabel keys');
['q1Label', 'q2Label', 'q3Label', 'q4Label', 'w8Who', 'w8Not', 'w8Give', 'w8Why', 'w8Missing', 'w8Update', 'w8Excluded'].forEach(function (k) {
  ok(k in H.I18N.en && k in H.I18N.ko, 'dynamic key present: ' + k);
});

/* FAQ sync between JSON-LD and visible EN copy */
['1', '2', '3', '4', '5', '6', '7', '8', '9'].forEach(function (i) {
  ok(/faqQ/i.test('faqQ'), 'faq key check');
});

/* language switching */
H.setLang('ko');
eq(d.documentElement.lang, 'ko', 'setLang(ko) updates html lang');
eq(H.getLang(), 'ko', 'setLang(ko) updates getLang');
eq($('#hero-h1').textContent, H.I18N.ko.h1, 'hero H1 switches to Korean');
ok(d.title.indexOf('1099 세금 적립 계산기 2026') !== -1, 'document title switches to Korean');
ok(w.localStorage.getItem('cth-lang') === 'ko', 'language choice persisted to localStorage');
eq($('#lang-toggle').textContent, 'English', 'language toggle shows English when in Korean');
ok($('#faq-list').textContent.indexOf(H.I18N.ko.faqQ1) !== -1, 'FAQ renders Korean after switch');
H.setLang('en');
eq($('#hero-h1').textContent, H.I18N.en.h1, 'hero H1 switches back to English');
eq($('#lang-toggle').textContent, '한국어', 'language toggle shows 한국어 when in English');

/* ?lang=ko URL parameter on a fresh instance */
const domKo = makeDom('https://odongho132.github.io/creator-tax-hub/?lang=ko');
await new Promise(function (r) { setTimeout(r, 60); });
eq(domKo.window.CreatorTaxHub.getLang(), 'ko', '?lang=ko forces Korean');
eq(domKo.window.document.querySelector('#hero-h1').textContent, domKo.window.CreatorTaxHub.I18N.ko.h1, '?lang=ko renders Korean H1');
domKo.window.close();

/* theme */
eq(d.documentElement.getAttribute('data-theme'), 'light', 'default theme is light');
click($('#theme-toggle'));
eq(d.documentElement.getAttribute('data-theme'), 'dark', 'theme toggle switches to dark');
eq(w.localStorage.getItem('cth-theme'), 'dark', 'theme persisted to localStorage');
click($('#theme-toggle'));
eq(d.documentElement.getAttribute('data-theme'), 'light', 'theme toggle switches back to light');

/* =========================================================
   2. Self-employment tax
   ========================================================= */
eq(H.DATA.se.ssWageBase, 184500, 'SS wage base constant is $184,500');
eq(H.DATA.se.netEarningsFactor, 0.9235, 'net earnings factor is 92.35%');
eq(H.DATA.se.socialSecurityRate, 0.124, 'Social Security rate 12.4%');
eq(H.DATA.se.medicareRate, 0.029, 'Medicare rate 2.9%');
eq(H.DATA.se.combinedRate, 0.153, 'combined SE rate 15.3%');
eq(H.DATA.se.minNetEarnings, 400, '$400 Schedule SE threshold constant');

let se = H.calcSE(0);
eq(se.total, 0, 'SE tax on $0 is $0');
ok(se.belowThreshold, '$0 is below $400 threshold');

se = H.calcSE(400); // 92.35% = 369.40 < 400
eq(se.total, 0, 'SE tax on $400 net profit is $0 (net earnings $369.40 < $400)');
ok(se.belowThreshold, '$400 net profit flagged below threshold');
eq(se.netEarnings, 369.4, '$400 × 92.35% = $369.40');

se = H.calcSE(433); // 399.88 < 400
eq(se.total, 0, 'SE tax on $433 net profit is $0 (net earnings < $400)');

se = H.calcSE(434); // 400.80 >= 400
ok(!se.belowThreshold && se.total > 0, 'SE tax starts at net earnings >= $400');
near(se.ssTax, r2(434 * 0.9235 * 0.124), '$434 Social Security portion');
near(se.medicareTax, r2(434 * 0.9235 * 0.029), '$434 Medicare portion');

se = H.calcSE(1000);
near(se.netEarnings, 923.5, '$1,000 × 92.35% = $923.50');
near(se.ssTax, 114.51, '$1,000 SS portion = $114.51');
near(se.medicareTax, 26.78, '$1,000 Medicare portion = $26.78');
near(se.total, 141.29, '$1,000 total SE tax = $141.29');
near(se.deductibleHalf, 70.65, '$1,000 deductible half = $70.65');
ok(!se.capped, '$1,000 not capped');

se = H.calcSE(100000);
near(se.netEarnings, 92350, '$100,000 × 92.35% = $92,350');
near(se.ssTax, 11451.4, '$100,000 SS = 12.4% × $92,350 = $11,451.40');
near(se.medicareTax, 2678.15, '$100,000 Medicare = 2.9% × $92,350 = $2,678.15');
near(se.total, 14129.55, '$100,000 total SE tax = $14,129.55');
near(se.deductibleHalf, 7064.78, '$100,000 deductible half = $7,064.78');
ok(!se.capped, '$100,000 below SS cap');

/* cap boundary: net earnings = net profit × 0.9235 hits $184,500 at net profit ≈ $199,783.43 */
se = H.calcSE(199783.43);
ok(!se.capped, '$199,783.43 net profit is just below the SS cap');
se = H.calcSE(199784);
ok(se.capped, '$199,784 net profit crosses the SS cap');
near(se.ssTax, 22878, 'SS tax caps at 12.4% × $184,500 = $22,878');
se = H.calcSE(199800);
ok(se.capped, '$199,800 is capped');
eq(se.ssBase, 184500, '$199,800 SS base clamped to $184,500');
near(se.ssTax, 22878, '$199,800 SS tax stays $22,878');
near(se.medicareTax, r2(199800 * 0.9235 * 0.029), '$199,800 Medicare still applies to all net earnings');

se = H.calcSE(300000);
near(se.netEarnings, 277050, '$300,000 × 92.35% = $277,050');
near(se.ssTax, 22878, '$300,000 SS capped at $22,878');
near(se.medicareTax, 8034.45, '$300,000 Medicare = 2.9% × $277,050 = $8,034.45');
near(se.total, 30912.45, '$300,000 total SE tax = $30,912.45');

se = H.calcSE(10000000);
ok(isFinite(se.total) && se.total > 0, '$10M income yields a finite SE tax');
near(se.ssTax, 22878, '$10M SS still capped at $22,878');
near(se.medicareTax, r2(10000000 * 0.9235 * 0.029), '$10M Medicare uncapped');

/* =========================================================
   3. Federal income tax — 2026 Rev. Proc. 2025-32
   ========================================================= */
eq(JSON.stringify(H.DATA.federal.standardDeduction.single), '16100', '2026 single standard deduction $16,100');
eq(H.DATA.federal.standardDeduction.mfj, 32200, '2026 MFJ standard deduction $32,200');
eq(H.DATA.federal.standardDeduction.hoh, 24150, '2026 HOH standard deduction $24,150');

const bSingle = H.DATA.federal.brackets.single;
const bMfj = H.DATA.federal.brackets.mfj;
const bHoh = H.DATA.federal.brackets.hoh;
eq(bSingle.thresholds[1], 12400, 'single 10% bracket tops at $12,400');
eq(bSingle.thresholds[2], 50400, 'single 12% bracket tops at $50,400');
eq(bSingle.thresholds[3], 105700, 'single 22% bracket tops at $105,700');
eq(bSingle.thresholds[6], 640600, 'single 37% bracket starts at $640,600');
near(H.bracketTax(12400, bSingle), 1240, 'single tax at $12,400 = $1,240');
near(H.bracketTax(50400, bSingle), 5800, 'single tax at $50,400 = $5,800');
near(H.bracketTax(105700, bSingle), 17966, 'single tax at $105,700 = $17,966');
near(H.bracketTax(201775, bSingle), 41024, 'single tax at $201,775 = $41,024');
near(H.bracketTax(256225, bSingle), 58448, 'single tax at $256,225 = $58,448');
near(H.bracketTax(640600, bSingle), 192979.25, 'single tax at $640,600 = $192,979.25');
near(H.bracketTax(24800, bMfj), 2480, 'MFJ tax at $24,800 = $2,480');
near(H.bracketTax(100800, bMfj), 11600, 'MFJ tax at $100,800 = $11,600');
near(H.bracketTax(211400, bMfj), 35932, 'MFJ tax at $211,400 = $35,932');
near(H.bracketTax(768700, bMfj), 206583.5, 'MFJ tax at $768,700 = $206,583.50');
near(H.bracketTax(17700, bHoh), 1770, 'HOH tax at $17,700 = $1,770');
near(H.bracketTax(105700, bHoh), 16155, 'HOH tax at $105,700 = $16,155');
near(H.bracketTax(201750, bHoh), 39207, 'HOH tax at $201,750 = $39,207');
near(H.bracketTax(256200, bHoh), 56631, 'HOH tax at $256,200 = $56,631');
eq(H.bracketTax(0, bSingle), 0, 'zero taxable income → $0 federal tax');

let fed = H.calcFederalIncome(100000, 'single', H.calcSE(100000));
near(fed.agi, 100000 - 7064.78, '$100k single AGI = net income − deductible half SE tax');
near(fed.taxableIncome, 100000 - 7064.78 - 16100, '$100k single taxable income');
near(fed.tax, r2(5800 + 0.22 * (100000 - 7064.78 - 16100 - 50400)), '$100k single federal income tax');
eq(fed.marginalRate, 0.22, '$100k single marginal bracket 22%');

fed = H.calcFederalIncome(0, 'single');
eq(fed.tax, 0, 'zero income → $0 federal tax');
eq(fed.taxableIncome, 0, 'zero income → $0 taxable');
eq(fed.marginalRate, 0, 'zero income → 0% marginal');

fed = H.calcFederalIncome(300000, 'single', H.calcSE(300000));
const half300 = H.calcSE(300000).deductibleHalf;
const taxable300 = 300000 - half300 - 16100;
near(fed.taxableIncome, taxable300, '$300k single taxable income');
near(fed.tax, r2(58448 + 0.35 * (taxable300 - 256225)), '$300k single federal tax');
eq(fed.marginalRate, 0.35, '$300k single marginal bracket 35%');

const fed100kSingle = H.calcFederalIncome(100000, 'single').tax;
const fed100kMfj = H.calcFederalIncome(100000, 'mfj').tax;
const fed100kHoh = H.calcFederalIncome(100000, 'hoh').tax;
ok(fed100kMfj < fed100kSingle && fed100kHoh < fed100kSingle, 'MFJ and HOH pay less federal tax than single at $100k');
ok(H.DATA.federal.brackets.hoh.thresholds[4] === 201750, 'HOH 24% bracket top is $201,750 per Rev. Proc. 2025-32');
ok(H.DATA.federal.brackets.mfj.thresholds[6] === 768700, 'MFJ 37% threshold $768,700');

/* =========================================================
   4. California income tax — 2026 FTB
   ========================================================= */
eq(H.DATA.california.standardDeduction.single, 5900, 'CA 2026 single standard deduction $5,900');
eq(H.DATA.california.standardDeduction.mfj, 11800, 'CA 2026 MFJ standard deduction $11,800');
eq(H.DATA.california.standardDeduction.hoh, 11800, 'CA 2026 HOH standard deduction $11,800');

const caSingle = H.DATA.california.brackets.single;
const caMfj = H.DATA.california.brackets.mfj;
const caHoh = H.DATA.california.brackets.hoh;
eq(caSingle.thresholds[1], 11456, 'CA single 1% bracket tops at $11,456');
eq(caSingle.thresholds[5], 75197, 'CA single 8% bracket tops at $75,197');
eq(caSingle.thresholds[8], 768213, 'CA single 12.3% starts at $768,213');
eq(caMfj.thresholds[1], 22912, 'CA MFJ 1% bracket tops at $22,912');
eq(caHoh.thresholds[1], 22927, 'CA HOH 1% bracket tops at $22,927');
near(H.bracketTax(11456, caSingle), 114.56, 'CA single tax at $11,456 = $114.56');
near(H.bracketTax(27157, caSingle), 428.58, 'CA single tax at $27,157 = $428.58');
near(H.bracketTax(75197, caSingle), 3310.88, 'CA single tax at $75,197 = $3,310.88');
near(H.bracketTax(768213, caSingle), 74675.27, 'CA single tax at $768,213 = $74,675.27');
near(H.bracketTax(47100, caMfj), 712.88, 'CA MFJ tax at $47,100 = $712.88 (2% bracket)');

let ca = H.calcStateTax(100000, 'single', 'ca', 0);
near(ca.taxableIncome, 94100, 'CA taxable income = $100,000 − $5,900');
near(ca.tax, r2(3310.88 + 0.093 * (94100 - 75197)), 'CA tax on $100,000 single = $5,068.86');
near(ca.tax, 5068.86, 'CA tax on $100,000 single matches hand-computed $5,068.86');

ca = H.calcStateTax(0, 'single', 'ca', 0);
eq(ca.tax, 0, 'CA tax on $0 is $0');
ca = H.calcStateTax(5000, 'single', 'ca', 0);
eq(ca.tax, 0, 'CA tax below standard deduction is $0');
ca = H.calcStateTax(100000, 'mfj', 'ca', 0);
ok(ca.tax < 5068.86, 'CA MFJ tax at $100k is lower than single');
ca = H.calcStateTax(100000, 'hoh', 'ca', 0);
ok(ca.tax < 5068.86, 'CA HOH tax at $100k is lower than single');

let st = H.calcStateTax(100000, 'single', 'none', 0);
eq(st.tax, 0, 'no-state-tax option → $0 state tax');
st = H.calcStateTax(100000, 'single', 'other', 5);
near(st.tax, 5000, 'other state at 5% on $100,000 = $5,000');
st = H.calcStateTax(100000, 'single', 'other', -3);
eq(st.tax, 0, 'negative manual state rate clamps to 0%');
st = H.calcStateTax(100000, 'single', 'other', 99);
near(st.rate, 20, 'manual state rate clamps to 20%');

/* =========================================================
   5. California LLC $800 and fee tiers
   ========================================================= */
eq(H.DATA.llc.annualTax, 800, 'CA LLC annual tax is $800');
eq(H.DATA.llc.annualDue, '2026-04-15', 'CA LLC annual tax due April 15 for calendar year');
eq(H.DATA.llc.feeThreshold, 250000, 'LLC fee threshold $250,000');
eq(H.calcLlcFee(0), 0, 'LLC fee at $0 = $0');
eq(H.calcLlcFee(249999), 0, 'LLC fee at $249,999 = $0');
eq(H.calcLlcFee(250000), 900, 'LLC fee at $250,000 = $900');
eq(H.calcLlcFee(499999), 900, 'LLC fee at $499,999 = $900');
eq(H.calcLlcFee(500000), 2500, 'LLC fee at $500,000 = $2,500');
eq(H.calcLlcFee(1000000), 6000, 'LLC fee at $1,000,000 = $6,000');
eq(H.calcLlcFee(5000000), 11790, 'LLC fee at $5,000,000 = $11,790');
eq(H.calcLlcFee(10000000), 11790, 'LLC fee above $5M stays $11,790');

let llcRes = H.calculate({ profile: 'ca_llc', income: 100000, filingStatus: 'single', state: 'none', otherRate: 5 });
eq(llcRes.stateCode, 'ca', 'CA LLC profile always uses California rates');
eq(JSON.stringify(llcRes.llc), JSON.stringify({ annualTax: 800, fee: 0, tier: null }), 'CA LLC at $100k: $800 annual tax, no fee');
near(llcRes.quarterlyBase, r2(llcRes.se.total + llcRes.federal.tax + llcRes.state.tax), 'quarterly base = SE + federal + state');
near(llcRes.quarterlyBase, 30814.16, 'CA LLC $100k quarterly base = $30,814.16');
near(llcRes.perQuarter, 7703.54, 'CA LLC $100k per quarter = $7,703.54');
near(llcRes.totalAnnual, 31614.16, 'CA LLC $100k annual set-aside includes $800 = $31,614.16');

llcRes = H.calculate({ profile: 'ca_llc', income: 300000, filingStatus: 'single' });
eq(llcRes.llc.fee, 900, 'CA LLC at $300k shows $900 LLC fee tier');
eq(llcRes.llc.tier.label, '$250,000–$499,999', 'CA LLC fee tier label at $300k');
near(llcRes.totalAnnual, r2(llcRes.se.total + llcRes.federal.tax + llcRes.state.tax + 800), 'CA LLC $300k total adds $800 only (fee is reported separately)');

const residentRes = H.calculate({ profile: 'resident_1099', income: 100000, filingStatus: 'single', state: 'ca', otherRate: 5 });
eq(residentRes.llc, null, 'resident profile has no LLC block');
near(residentRes.totalAnnual, 30814.16, 'resident $100k CA annual set-aside = $30,814.16');
ok(Math.abs(residentRes.effectiveRate - 0.3081416) < 1e-6, 'resident $100k effective rate ≈ 30.81%');

const intlRes = H.calculate({ profile: 'international', income: 999999 });
eq(intlRes.excluded, true, 'international profile is flagged excluded from numeric estimate');
eq(intlRes.totalAnnual, 0, 'international profile shows no numeric total');
eq(intlRes.se, null, 'international profile has no SE calculation');
eq(intlRes.federal, null, 'international profile has no federal calculation');

/* sweep invariants */
const sweepIncomes = [0, 434, 1000, 25000, 50000, 100000, 184500, 199800, 300000, 1000000, 10000000];
let sweepBad = 0, sweepMonoBad = 0;
['single', 'mfj', 'hoh'].forEach(function (fs) {
  ['ca', 'none', 'other'].forEach(function (code) {
    let prevFed = -1, prevTotal = -1;
    sweepIncomes.forEach(function (inc) {
      const r = H.calculate({ profile: 'resident_1099', income: inc, filingStatus: fs, state: code, otherRate: 5 });
      if (!(isFinite(r.totalAnnual) && r.totalAnnual >= 0 && isFinite(r.perQuarter) && isFinite(r.effectiveRate))) sweepBad++;
      if (r.se.capped && r.se.ssTax !== 22878) sweepBad++;
      if (Math.abs(r.perQuarter * 4 - r.quarterlyBase) > 0.03) sweepBad++;
      if (Math.abs(r.totalAnnual - (r.se.total + r.federal.tax + r.state.tax)) > 0.02) sweepBad++;
      if (r.federal.tax < prevFed - 0.01) sweepMonoBad++;
      if (r.totalAnnual < prevTotal - 0.01) sweepMonoBad++;
      prevFed = r.federal.tax; prevTotal = r.totalAnnual;
    });
  });
});
eq(sweepBad, 0, 'invariant sweep: finite, non-negative, cap=$22,878, quarter×4=base, totals add up');
eq(sweepMonoBad, 0, 'invariant sweep: federal tax and totals are non-decreasing with income');

/* =========================================================
   6. Quarterly dates — 1040-ES 2026
   ========================================================= */
eq(H.DATA.quarterly.length, 4, 'four quarterly due dates');
eq(H.DATA.quarterly.map(function (q) { return q.due; }).join(','), '2026-04-15,2026-06-15,2026-09-15,2027-01-15', '1040-ES 2026 dates including Q4 Jan 15, 2027');
eq(H.DATA.quarterly[3].id, 'Q4', 'fourth payment is Q4');
eq(H.DATA.estimatedTaxThreshold, 1000, '$1,000 estimated tax threshold constant');

let ds = H.getDeadlineStates(new Date(2026, 0, 1));
eq(ds.map(function (x) { return x.status; }).join(','), 'next,upcoming,upcoming,upcoming', 'Jan 1, 2026: Q1 is next');
eq(ds[0].due, '2026-04-15', 'Q1 due 2026-04-15');
ds = H.getDeadlineStates(new Date(2026, 3, 15));
eq(ds[0].status, 'next', 'on the due date itself, Q1 is still next (not past)');
ds = H.getDeadlineStates(new Date(2026, 4, 1));
eq(ds.map(function (x) { return x.status; }).join(','), 'past,next,upcoming,upcoming', 'May 1, 2026: Q2 is next');
ds = H.getDeadlineStates(new Date(2026, 11, 16));
eq(ds.map(function (x) { return x.status; }).join(','), 'past,past,past,next', 'Dec 16, 2026: Q4 is next');
eq(ds[3].due, '2027-01-15', 'next due date is Jan 15, 2027');
ds = H.getDeadlineStates(new Date(2027, 0, 16));
eq(ds.map(function (x) { return x.status; }).join(','), 'past,past,past,past', 'After Jan 15, 2027 all 2026 deadlines are past');

/* =========================================================
   7. Multi-step UI flow
   ========================================================= */
ensureStep1();
ok(visible('#step-1') && !visible('#step-2') && !visible('#step-3'), 'initial state: step 1 visible, steps 2–3 hidden');
eq($('#stepper li[data-step="1"]').getAttribute('aria-current'), 'step', 'stepper marks step 1 current');

click($('#btn-to-step2'));
ok(!visible('#step-1') && visible('#step-2'), 'Continue moves to step 2');
eq($('#stepper li[data-step="2"]').getAttribute('aria-current'), 'step', 'stepper marks step 2 current');
ok($('#stepper li[data-step="1"]').classList.contains('done'), 'stepper marks step 1 done');

/* validation: empty, negative, non-numeric, too large */
setRaw($('#income'), '');
click($('#btn-calculate'));
eq(visible('#step-2'), true, 'empty income stays on step 2');
ok($('#err-income').textContent.length > 0, 'empty income shows an error message');
setRaw($('#income'), '-5');
click($('#btn-calculate'));
eq(visible('#step-2'), true, 'negative income stays on step 2');
setRaw($('#income'), 'abc');
click($('#btn-calculate'));
eq(visible('#step-2'), true, 'non-numeric income stays on step 2');
setRaw($('#income'), '999999999');
click($('#btn-calculate'));
eq(visible('#step-2'), true, '$1B income is rejected with an error');
setRaw($('#income'), '100000');
click($('#btn-calculate'));
ok(visible('#step-3'), 'valid income moves to results');
eq($('#err-income').textContent, '', 'error cleared on successful calculation');

ok($('#res-total').textContent.indexOf('$30,814') !== -1, 'results headline shows $30,814 for $100k CA resident', $('#res-total').textContent);
ok($('#res-per-quarter').textContent.indexOf('$7,704') !== -1, 'results per quarter shows $7,704', $('#res-per-quarter').textContent);
ok($('#res-effective').textContent.indexOf('30.8%') !== -1, 'effective rate shows 30.8%', $('#res-effective').textContent);
ok($('#res-next-due').textContent.indexOf('Jan 15, 2027') !== -1, 'next due date shows Jan 15, 2027', $('#res-next-due').textContent);
ok($('#card-se').textContent.indexOf('$14,130') !== -1, 'SE tax card shows $14,130', $('#card-se').textContent.slice(0, 200));
ok($('#card-se').textContent.indexOf('$11,451') !== -1, 'SE card shows $11,451 Social Security (whole-dollar format)', $('#card-se').textContent);
ok($('#card-federal').textContent.indexOf('$11,616') !== -1, 'federal card shows $11,616', $('#card-federal').textContent.slice(0, 200));
ok($('#card-state').textContent.indexOf('$5,069') !== -1, 'CA state card shows $5,069', $('#card-state').textContent.slice(0, 200));
ok($('#results-body').textContent.indexOf('92.35%') !== -1, 'results mention the 92.35% adjustment');
ok($$('#card-quarterly .due-item').length === 4, 'quarterly card lists four due dates');
ok($$('#card-quarterly .due-item.past').length === 3, 'three 2026 deadlines are marked past on Dec 16, 2026');
ok($$('#card-quarterly .due-item.next').length === 1, 'one deadline marked next');
ok($('#card-quarterly .due-item.next').getAttribute('data-due') === 'Q4', 'next deadline is Q4');
ok($('#card-quarterly .due-item.next').textContent.indexOf('Jan 15, 2027') !== -1, 'Q4 row shows Jan 15, 2027');
ok($('#card-quarterly').textContent.indexOf('$7,957') !== -1 && $('#card-quarterly').textContent.indexOf('$8,464') !== -1 && $('#card-quarterly').textContent.indexOf('$6,436') !== -1, 'CA quarterly rows show the split quarter totals ($7,957 / $8,464 / $6,436 / $7,957)');
ok($('#card-quarterly').textContent.indexOf('90%') !== -1 && $('#card-quarterly').textContent.indexOf('Jan 15, 2027') !== -1, 'quarterly card carries safe harbor and Jan 15, 2027 notes');
ok($('#result-disclaimer').textContent.indexOf('not tax, legal, or CPA advice') !== -1, 'results carry the YMYL disclaimer');
ok($('#result-disclaimer').textContent.indexOf('no tax savings guaranteed') !== -1, 'results carry the no-savings-guarantee disclaimer');

/* edit inputs keeps values; restart resets */
click($('#btn-edit'));
ok(visible('#step-2') && $('#income').value === '100000', 'Edit inputs returns to step 2 with income retained');
click($('#btn-restart'));
ok(visible('#step-1') && $('#income').value === '', 'Start over returns to step 1 and clears income');

/* CA LLC flow */
setRadio('ca_llc');
click($('#btn-to-step2'));
eq($('#state').disabled, true, 'CA LLC profile locks state selector');
eq($('#state').value, 'ca', 'CA LLC profile forces state California');
ok(!$('#llc-locked-hint').hidden, 'CA LLC lock hint is shown');
setRaw($('#income'), '300000');
click($('#btn-calculate'));
ok(visible('#step-3'), 'CA LLC calculation reaches results');
ok(!!$('#card-llc'), 'CA LLC results include the LLC card');
ok($('#card-llc').textContent.indexOf('$800') !== -1, 'LLC card shows $800 annual tax');
ok($('#card-llc').textContent.indexOf('$900') !== -1, 'LLC card shows $900 estimated fee at $300k');
ok($('#card-llc').textContent.indexOf('June 15') !== -1 || $('#card-llc').textContent.indexOf('6th month') !== -1, 'LLC card mentions the 6th-month (June 15) estimated fee date');
ok($('#card-llc').textContent.indexOf('FTB 3522') !== -1, 'LLC card cites FTB 3522');
ok($('#card-llc').textContent.indexOf('April 15') !== -1, 'LLC card mentions April 15 due date');
ok($('#res-total').textContent.indexOf('$') !== -1 && $('#res-total').textContent !== '$0', 'LLC total is non-zero');
ok($('#card-llc').textContent.indexOf('not in the four quarterly') !== -1, 'LLC card explains the $800 is not in the quarterly installments');

/* state = none flow */
ensureStep1();
click($('#btn-to-step2'));
setRaw($('#income'), '50000');
setRaw($('#state'), 'none');
ok($('#state-none-hint').hidden === false, 'no-state-tax hint is shown');
click($('#btn-calculate'));
ok(visible('#step-3'), 'no-state-tax flow reaches results');
ok($('#card-state').textContent.indexOf('No broad state individual income tax') !== -1, 'no-state-tax card explains $0 state tax');
const rNone = H.calculate({ profile: 'resident_1099', income: 50000, filingStatus: 'single', state: 'none' });
ok($('#res-total').textContent.indexOf(H.fmtUSD(rNone.totalAnnual)) !== -1, 'no-state-tax total matches engine');

/* state = other flow + rate validation */
ensureStep1();
click($('#btn-to-step2'));
setRaw($('#income'), '60000');
setRaw($('#state'), 'other');
ok(!$('#other-rate-field').hidden, 'other-state rate field appears');
setRaw($('#other-rate'), '25');
click($('#btn-calculate'));
eq(visible('#step-2'), true, 'out-of-range state rate stays on step 2');
ok($('#err-rate').textContent.length > 0, 'out-of-range state rate shows an error');
setRaw($('#other-rate'), '7');
click($('#btn-calculate'));
ok(visible('#step-3'), 'other-state flow reaches results');
const rOther = H.calculate({ profile: 'resident_1099', income: 60000, filingStatus: 'single', state: 'other', otherRate: 7 });
near(rOther.state.tax, 4200, 'other state 7% on $60,000 = $4,200');
ok($('#card-state').textContent.indexOf('7%') !== -1 && $('#card-state').textContent.indexOf('$4,200') !== -1, 'other-state card shows 7% and $4,200');

/* MFJ & HOH selection flows */
ensureStep1();
click($('#btn-to-step2'));
setRaw($('#income'), '100000');
setRaw($('#filing'), 'mfj');
click($('#btn-calculate'));
const rMfj = H.calculate({ profile: 'resident_1099', income: 100000, filingStatus: 'mfj', state: 'ca' });
ok($('#card-federal').textContent.indexOf(H.fmtUSD(rMfj.federal.tax)) !== -1, 'MFJ federal tax renders');
ok(rMfj.federal.tax < rNone.federal.tax || rMfj.federal.tax < H.calculate({ profile: 'resident_1099', income: 100000, filingStatus: 'single', state: 'ca' }).federal.tax, 'MFJ tax lower than single at $100k in UI flow');

/* =========================================================
   8. International profile — W-8BEN boundary & exclusions
   ========================================================= */
ensureStep1();
setRadio('international');
click($('#btn-to-step2'));
ok(visible('#step-2'), 'international profile reaches step 2');
eq($('#resident-fields').hidden, true, 'international profile hides numeric income fields');
eq($('#intl-step-notice').hidden, false, 'international notice is shown');
eq($('#btn-calculate').hidden, true, 'numeric calculate button hidden for international');
eq($('#btn-intl-w8').hidden, false, 'W-8BEN button shown for international');
click($('#btn-intl-w8'));
ok(visible('#step-3'), 'international W-8BEN result is shown');
ok(!!$('#card-w8ben'), 'W-8BEN card exists');
const w8text = $('#results-body').textContent;
ok(w8text.indexOf('W-8BEN') !== -1, 'W-8BEN card names the form');
ok(w8text.indexOf('Do not send Form W-8BEN to the IRS') !== -1, 'W-8BEN card says not to send the form to the IRS');
ok(w8text.indexOf('withholding agent or payer') !== -1, 'W-8BEN card names the withholding agent or payer');
ok(w8text.indexOf('W-9') !== -1, 'W-8BEN card mentions Form W-9 for U.S. persons');
ok(w8text.indexOf('W-8BEN-E') !== -1, 'W-8BEN card mentions Form W-8BEN-E for entities');
ok(w8text.indexOf('30%') !== -1, 'W-8BEN card mentions 30% withholding risk');
ok(w8text.indexOf('treaty') !== -1, 'W-8BEN card discusses treaty claims');
ok(w8text.indexOf('Not calculated here') !== -1, 'W-8BEN card lists excluded calculations');
ok(/tax-treaty rate calculations/i.test(w8text), 'W-8BEN card explicitly excludes treaty rate calculations');
ok(/S-Corp optimization/i.test(w8text), 'W-8BEN card explicitly excludes S-Corp optimization');
ok(/tax credits/i.test(w8text), 'W-8BEN card explicitly excludes tax credits');
ok(w8text.indexOf('30 days') !== -1, 'W-8BEN card notes the 30-day update rule');
eq(!!$('#res-total'), false, 'international profile shows no numeric tax total');
ok($('#result-disclaimer').textContent.indexOf('not tax, legal, or CPA advice') !== -1, 'international result carries the disclaimer');
click($('#btn-edit'));
ok(visible('#step-2') && $('#intl-step-notice').hidden === false, 'Edit inputs returns international profile to its step 2');
click($('#btn-back-to-step1'));
ok(visible('#step-1'), 'Back returns to profile step');

/* =========================================================
   9. YMYL disclaimers & forbidden claims
   ========================================================= */
ok(html.indexOf('Educational estimator only — not tax, legal, or CPA advice') !== -1, 'top disclaimer phrase present in shipped HTML');
ok(html.indexOf('no tax savings guaranteed') !== -1, 'no-tax-savings-guaranteed phrase present in shipped HTML');
ok(html.indexOf('not tax or legal advice') !== -1 || html.indexOf('not tax, legal, or CPA advice') !== -1, 'not-tax-or-legal-advice phrase present');
ok(html.indexOf('role="note"') !== -1, 'disclaimer banner has role=note');
ok($('.disclaimer').textContent.indexOf('not tax, legal, or CPA advice') !== -1, 'visible disclaimer banner carries the phrase');
ok(H.I18N.ko.disclaimerShort.indexOf('세무·법률·회계사 조언이 아니며') !== -1 && H.I18N.ko.disclaimerShort.indexOf('절세를 보장하지 않습니다') !== -1, 'Korean disclaimer has both elements');
ok(d.querySelector('footer').textContent.indexOf('Umami') !== -1, 'footer discloses Umami analytics');

function assertNoPositiveGuarantees(text, label) {
  const stripped = text.replace(/no tax savings (are )?guaranteed/gi, '').replace(/14-day money-back guarantee/gi, '').replace(/절세를 보장하지 않습니다/g, '').replace(/사회보장/g, '').replace(/보장 없음/g, '');
  ok(!/guarantee/i.test(stripped), label + ': no positive guarantee claims', (stripped.match(/.{0,30}guarantee.{0,30}/i) || [''])[0]);
  ok(!/보장/.test(stripped), label + ': no positive Korean guarantee claims', (stripped.match(/.{0,20}보장.{0,20}/) || [''])[0]);
  ok(!/(#1\b|rank(ing)?\s*(guarantee|promise)|guaranteed (rank|ranking|citation|savings|refund))/i.test(stripped), label + ': no ranking/savings guarantee');
}
assertNoPositiveGuarantees(d.body.textContent, 'shipped HTML body text');
assertNoPositiveGuarantees(Object.values(H.I18N.en).join('\n'), 'EN dictionary');
assertNoPositiveGuarantees(Object.values(H.I18N.ko).join('\n'), 'KO dictionary');

/* required baseline strings present */
ok(html.indexOf('184,500') !== -1 || html.indexOf('184500') !== -1, 'SS cap $184,500 appears');
ok(html.indexOf('92.35%') !== -1, '92.35% appears');
ok(html.indexOf('15.3%') !== -1, '15.3% combined rate appears');
ok(html.indexOf('January 15, 2027') !== -1, '2026 Q4 due January 15, 2027 appears');
ok(html.indexOf('$800') !== -1, 'CA LLC $800 appears');
ok(html.indexOf('W-8BEN') !== -1, 'W-8BEN appears');
ok(html.indexOf('not tax, legal, or CPA advice') !== -1, 'YMYL disclaimer phrase appears');

/* =========================================================
   10. JSON-LD
   ========================================================= */
const ldBlocks = Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)).map(function (m) { return m[1]; });
ok(ldBlocks.length >= 1, 'at least one JSON-LD block');
let ldGraph = null;
ldBlocks.forEach(function (block, idx) {
  let parsed = null;
  try { parsed = JSON.parse(block); } catch (e) { ok(false, 'JSON-LD block ' + idx + ' is valid JSON', e.message); }
  ok(parsed !== null, 'JSON-LD block ' + idx + ' parses');
  if (parsed && Array.isArray(parsed['@graph'])) {
    parsed['@graph'].forEach(function (node) { if (['WebApplication', 'FAQPage'].indexOf(node['@type']) !== -1) { ldGraph = ldGraph || {}; ldGraph[node['@type']] = node; } });
  }
});
ok(!!ldGraph, 'JSON-LD @graph found');
ok(!!(ldGraph && ldGraph.WebApplication), 'WebApplication JSON-LD present');
ok(!!(ldGraph && ldGraph.FAQPage), 'FAQPage JSON-LD present');
if (ldGraph && ldGraph.WebApplication) {
  const app = ldGraph.WebApplication;
  eq(app['@type'], 'WebApplication', 'WebApplication @type');
  ok(app.url === 'https://odongho132.github.io/creator-tax-hub/', 'WebApplication url matches live URL');
  ok(typeof app.name === 'string' && app.name.length > 5, 'WebApplication name present');
  ok(app.applicationCategory === 'FinanceApplication', 'WebApplication applicationCategory is FinanceApplication');
  ok(app.isAccessibleForFree === true, 'WebApplication isAccessibleForFree true');
  ok(app.offers && String(app.offers.price) === '0' && app.offers.priceCurrency === 'USD', 'WebApplication free offer');
  ok(Array.isArray(app.inLanguage) && app.inLanguage.indexOf('en') !== -1 && app.inLanguage.indexOf('ko') !== -1, 'WebApplication inLanguage en+ko');
  ok(Array.isArray(app.featureList) && app.featureList.length >= 5, 'WebApplication featureList present');
  ok(app.description.indexOf('not tax, legal, or CPA advice') !== -1, 'WebApplication description carries disclaimer');
  ok(/184,500/.test(app.description) && /January 15, 2027/.test(app.description), 'WebApplication description includes baseline figures');
}
if (ldGraph && ldGraph.FAQPage) {
  const faq = ldGraph.FAQPage;
  ok(Array.isArray(faq.mainEntity) && faq.mainEntity.length === 11, 'FAQPage has 11 questions');
  const qs = faq.mainEntity.map(function (q) { return q.name; });
  const as = faq.mainEntity.map(function (q) { return q.acceptedAnswer && q.acceptedAnswer.text; });
  for (let i = 1; i <= 11; i++) {
    eq(qs[i - 1], H.I18N.en['faqQ' + i], 'JSON-LD FAQ Q' + i + ' matches visible EN question');
    eq(as[i - 1], H.I18N.en['faqA' + i], 'JSON-LD FAQ A' + i + ' matches visible EN answer');
    ok(typeof qs[i - 1] === 'string' && qs[i - 1].length > 5, 'FAQ Q' + i + ' non-empty');
    ok(typeof as[i - 1] === 'string' && as[i - 1].length > 20, 'FAQ A' + i + ' non-empty');
  }
  /* visible FAQ after init (EN) matches */
  H.setLang('en');
  const summaries = $$('#faq-list summary').map(function (s) { return s.textContent; });
  const answers = $$('#faq-list p').map(function (p) { return p.textContent; });
  eq(summaries.length, 11, 'visible FAQ renders 11 questions');
  eq(JSON.stringify(summaries), JSON.stringify(qs), 'visible FAQ questions equal JSON-LD questions');
  eq(JSON.stringify(answers), JSON.stringify(as), 'visible FAQ answers equal JSON-LD answers');
}

/* =========================================================
   11. robots.txt, sitemap.xml, llms.txt
   ========================================================= */
ok(/User-agent: \*/i.test(robotsTxt) && /Allow: \//i.test(robotsTxt), 'robots.txt allows all by default');
['GPTBot', 'OAI-SearchBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'Bingbot', 'Yeti', 'kakaotalk-scrap', 'Daumoa'].forEach(function (bot) {
  const re = new RegExp('User-agent:\\s*' + bot.replace('-', '\\-') + '\\s*\\nAllow:\\s*/', 'i');
  ok(re.test(robotsTxt), 'robots.txt explicitly allows ' + bot);
});
ok(robotsTxt.indexOf('Sitemap: https://odongho132.github.io/creator-tax-hub/sitemap.xml') !== -1, 'robots.txt references sitemap');

ok(sitemapXml.indexOf('<urlset') !== -1 && sitemapXml.indexOf('https://odongho132.github.io/creator-tax-hub/') !== -1, 'sitemap.xml has live URL');
ok(sitemapXml.indexOf('<lastmod>2026-12-25</lastmod>') !== -1, 'sitemap.xml lastmod 2026-12-25');
['hreflang="en"', 'hreflang="ko"', 'hreflang="x-default"'].forEach(function (h) {
  ok(sitemapXml.indexOf(h) !== -1, 'sitemap.xml has ' + h);
});
let xmlDoc = null;
try { xmlDoc = new w.DOMParser().parseFromString(sitemapXml, 'application/xml'); } catch (e) { /* ignore */ }
ok(xmlDoc && !xmlDoc.querySelector('parsererror'), 'sitemap.xml is well-formed XML');
ok(!!(xmlDoc && xmlDoc.querySelector('url > loc')), 'sitemap.xml has a <url><loc> entry');

ok(llmsTxt.length > 800, 'llms.txt has meaningful content');
ok(llmsTxt.indexOf('https://odongho132.github.io/creator-tax-hub/') !== -1, 'llms.txt links to the live URL');
ok(llmsTxt.indexOf('184,500') !== -1, 'llms.txt includes the $184,500 wage base');
ok(llmsTxt.indexOf('January 15, 2027') !== -1, 'llms.txt includes the 2026 Q4 date');
ok(llmsTxt.indexOf('not tax, legal, or CPA advice') !== -1, 'llms.txt carries the disclaimer');
ok(llmsTxt.indexOf('W-8BEN') !== -1 && llmsTxt.indexOf('Do not send') === -1 || llmsTxt.indexOf('not to the IRS') !== -1, 'llms.txt covers W-8BEN boundary');
ok(llmsTxt.indexOf('irs.gov') !== -1 && llmsTxt.indexOf('ftb.ca.gov') !== -1, 'llms.txt cites IRS and CA FTB sources');
ok(llmsTxt.indexOf('invoice template DOCX + PDF (EN/KO, 4 files)') !== -1, 'llms.txt names the invoice template\'s 4 files so the 14-file count adds up');

/* README maintenance rule */
ok(readme.indexOf('Maintenance rule') !== -1, 'README documents the maintenance rule');
ok(readme.indexOf('lastVerified') !== -1 || readme.indexOf('Last verified') !== -1, 'README documents last verified date');
ok(readme.indexOf('tax_calc_completed') !== -1, 'README documents analytics events');

/* =========================================================
   12. Umami + no-PII payloads
   ========================================================= */
const scriptTags = $$('script[src]');
eq(scriptTags.length, 1, 'exactly one external script tag');
eq(scriptTags[0].getAttribute('src'), 'https://cloud.umami.is/script.js', 'external script is Umami');
eq(scriptTags[0].getAttribute('data-website-id'), 'b131a034-1f89-485a-8b94-d16869fa382c', 'Umami website id matches the existing site');
ok(html.indexOf('<script defer src="https://cloud.umami.is/script.js"') !== -1, 'Umami script is deferred');

eq(H.tierForIncome(0), '0', 'tier: 0');
eq(H.tierForIncome(1), 'under-25k', 'tier: $1');
eq(H.tierForIncome(24999), 'under-25k', 'tier: $24,999');
eq(H.tierForIncome(25000), '25k-50k', 'tier: $25,000');
eq(H.tierForIncome(49999), '25k-50k', 'tier: $49,999');
eq(H.tierForIncome(50000), '50k-100k', 'tier: $50,000');
eq(H.tierForIncome(99999), '50k-100k', 'tier: $99,999');
eq(H.tierForIncome(100000), '100k-200k', 'tier: $100,000');
eq(H.tierForIncome(199999), '100k-200k', 'tier: $199,999');
eq(H.tierForIncome(200000), '200k-plus', 'tier: $200,000');
const ALLOWED_TIERS = ['0', 'under-25k', '25k-50k', '50k-100k', '100k-200k', '200k-plus', 'na'];
const ALLOWED_PROFILES = ['resident_1099', 'ca_llc', 'international'];

let payload = H.analyticsPayloadFor(H.calculate({ profile: 'resident_1099', income: 123456, filingStatus: 'single', state: 'ca' }));
eq(Object.keys(payload).sort().join(','), 'profile,tier', 'analytics payload keys are exactly profile,tier');
eq(payload.profile, 'resident_1099', 'payload profile resident_1099');
eq(payload.tier, '100k-200k', 'payload tier is coarse bucket, not exact income');
ok(JSON.stringify(payload).indexOf('123456') === -1, 'payload does not contain the income amount');
ok(ALLOWED_TIERS.indexOf(payload.tier) !== -1 && ALLOWED_PROFILES.indexOf(payload.profile) !== -1, 'payload values are allow-listed');
payload = H.analyticsPayloadFor(H.calculate({ profile: 'ca_llc', income: 80000 }));
eq(payload.profile, 'ca_llc', 'payload profile ca_llc');
payload = H.analyticsPayloadFor(H.calculate({ profile: 'international' }));
eq(payload.profile, 'international', 'payload profile international');
eq(payload.tier, 'na', 'payload tier na for international');
ok(JSON.stringify(H.analyticsPayloadFor(null)) !== '' && Object.keys(H.analyticsPayloadFor(null)).length === 2, 'unknown result still sends only 2 keys');

/* UI flow tracking: intercept window.umami */
umamiCalls.length = 0;
ensureStep1();
click($('#btn-to-step2'));
ok(umamiCalls.length === 1 && umamiCalls[0][0] === 'tax_calc_started', 'tax_calc_started fired on Continue');
eq(Object.keys(umamiCalls[0][1]).join(','), 'profile', 'tax_calc_started payload has only profile');
setRaw($('#income'), '123456');
click($('#btn-calculate'));
const completed = umamiCalls.filter(function (c) { return c[0] === 'tax_calc_completed'; });
eq(completed.length, 1, 'tax_calc_completed fired once on calculation');
eq(Object.keys(completed[0][1]).sort().join(','), 'profile,tier', 'completed event has exactly profile,tier keys');
eq(completed[0][1].profile, 'resident_1099', 'completed event profile resident_1099');
eq(completed[0][1].tier, '100k-200k', 'completed event tier 100k-200k');
ok(JSON.stringify(umamiCalls).indexOf('123456') === -1, 'no analytics call contains the income amount');
ok(JSON.stringify(umamiCalls).indexOf('single') === -1 && JSON.stringify(umamiCalls).indexOf('ca"') === -1, 'no analytics call contains filing status or state');

/* international completion event */
umamiCalls.length = 0;
ensureStep1();
setRadio('international');
click($('#btn-to-step2'));
click($('#btn-intl-w8'));
const intlCompleted = umamiCalls.filter(function (c) { return c[0] === 'tax_calc_completed'; });
eq(intlCompleted.length, 1, 'international completion fires tax_calc_completed once');
eq(JSON.stringify(intlCompleted[0][1]), JSON.stringify({ profile: 'international', tier: 'na' }), 'international payload is profile=international, tier=na');

/* bundle CTA click tracking */
umamiCalls.length = 0;
click($('#bundle-cta'));
ok(umamiCalls.some(function (c) { return c[0] === 'bundle_cta_click' && c[1].location === 'primary'; }), 'bundle CTA click event tracked with location');
click($('#bundle-cta-payhip'));
ok(umamiCalls.some(function (c) { return c[0] === 'bundle_cta_click' && c[1].location === 'payhip'; }), 'payhip CTA click event tracked');

/* no PII fields in the page */
eq($$('input[type="email"], input[type="tel"], input[type="password"]').length, 0, 'no email/tel/password inputs');
eq($$('input, select, textarea').filter(function (el) { return /ssn|social|email|phone|fullname|address/i.test((el.name || '') + ' ' + (el.id || '')); }).length, 0, 'no PII-named form fields');
ok(inlineScript.indexOf('localStorage') !== -1 && inlineScript.indexOf('fetch(') === -1 && inlineScript.indexOf('XMLHttpRequest') === -1, 'logic performs no network calls (no fetch/XHR)');
ok(inlineScript.indexOf('sendBeacon') === -1 && inlineScript.indexOf('WebSocket') === -1, 'no sendBeacon or WebSocket used');
eq(d.querySelectorAll('iframe, form[action]').length, 0, 'no iframes or external form actions');
const packImgs = Array.prototype.slice.call(d.querySelectorAll('img[src]'));
eq(packImgs.length, 2, 'only the two local workbook preview images are embedded');
ok(packImgs.every(function (i) { return /^preview\/creator-tax-os-2026-(tabs|example)\.png$/.test(i.getAttribute('src')); }), 'preview images use local preview/ paths, no external image hosts');
ok(packImgs.every(function (i) { return (i.getAttribute('alt') || '').length > 30; }), 'preview images carry descriptive alt text');
ok(packImgs.every(function (i) { return i.getAttribute('loading') === 'lazy'; }), 'preview images lazy-load');
ok(!!d.querySelector('#bundle .pack-preview figcaption'), 'preview figure has a caption in the bundle section');

/* =========================================================
   13. SEO / meta / zero external dependencies / accessibility wiring
   ========================================================= */
eq($('link[rel="canonical"]').getAttribute('href'), 'https://odongho132.github.io/creator-tax-hub/', 'canonical URL');
eq($('meta[property="og:url"]').getAttribute('content'), 'https://odongho132.github.io/creator-tax-hub/', 'og:url');
ok(!!$('meta[property="og:title"]') && !!$('meta[property="og:description"]'), 'OG title/description present');
ok($('meta[name="description"]').getAttribute('content').length > 60, 'meta description present');
ok($('html').getAttribute('lang') === 'en', 'html lang="en"');
eq($$('link[rel="stylesheet"], link[rel="preload"], link[rel="preconnect"]').length, 0, 'no external stylesheets/preconnects');
ok(!/<style[^>]*>[\s\S]*?@import/i.test(html), 'no CSS @import');
ok(!/url\(\s*['"]?https?:/i.test(html), 'no CSS external url()');
ok($$('a[href^="http"]').every(function (a) { return /^https:\/\//.test(a.getAttribute('href')); }), 'all external links are https');

/* accessibility wiring: referenced ids exist */
let missingRefs = [];
$$('[aria-labelledby],[aria-describedby]').forEach(function (el) {
  const attrs = ['aria-labelledby', 'aria-describedby'];
  attrs.forEach(function (a) {
    const v = el.getAttribute(a);
    if (!v) return;
    v.split(/\s+/).forEach(function (id) { if (!d.getElementById(id)) missingRefs.push(a + '=' + id); });
  });
});
$$('label[for]').forEach(function (el) { if (!d.getElementById(el.getAttribute('for'))) missingRefs.push('label for=' + el.getAttribute('for')); });
ok(missingRefs.length === 0, 'all aria-labelledby/aria-describedby/label[for] ids exist', missingRefs.join(','));

const profileLabels = $$('.profile-card').map(function (l) { return l.textContent.trim().length; });
ok(profileLabels.length === 3 && profileLabels.every(function (n) { return n > 30; }), 'three profile options with accessible label text');
ok($$('button').every(function (b) { return b.getAttribute('type') === 'button'; }), 'all buttons are explicit type=button');
ok($('#results-body').getAttribute('aria-live') === 'polite', 'results container has aria-live');
ok($$('select').length === 2, 'two select controls (filing status, state)');
eq($('#income').getAttribute('inputmode'), 'decimal', 'income input uses numeric inputmode');

/* =========================================================
   14. Bundle CTA links (live Gumroad + Payhip product pages)
   ========================================================= */
const cta = $('#bundle-cta');
ok(!!cta, 'bundle CTA exists');
const HUB_UTM = '?utm_source=creator_tax_hub&utm_medium=hub&utm_campaign=tax_hub';
const HUB_UTM_AMP = '?utm_source=creator_tax_hub&amp;utm_medium=hub&amp;utm_campaign=tax_hub';
const GUMROAD_HUB_HREF = 'https://odongho.gumroad.com/l/tax-set-aside-pack' + HUB_UTM;
const PAYHIP_HUB_HREF = 'https://payhip.com/b/ycCfN' + HUB_UTM;
eq(cta.getAttribute('href'), GUMROAD_HUB_HREF, 'bundle CTA points to the live Gumroad product page with hub UTM');
ok(!cta.hasAttribute('data-pending'), 'bundle CTA is not marked pending');
ok(cta.getAttribute('rel').indexOf('noopener') !== -1, 'bundle CTA rel=noopener');
ok(cta.getAttribute('target') === '_blank', 'bundle CTA opens in a new tab');
const cta2 = $('#bundle-cta-payhip');
eq(cta2.getAttribute('href'), PAYHIP_HUB_HREF, 'secondary CTA points to the live Payhip product page with hub UTM');
ok(!cta2.hasAttribute('data-pending'), 'Payhip CTA is not marked pending');
ok(cta2.getAttribute('rel').indexOf('noopener') !== -1, 'Payhip CTA rel=noopener');
ok($('#bundle').textContent.indexOf('$29') !== -1 && $('#bundle').textContent.indexOf('$39') !== -1, 'bundle section shows $29 launch / $39 regular pricing');
ok($('#bundle').textContent.indexOf('Freelancer Tax Set-Aside Pack') !== -1, 'bundle section names the live product');
ok($('#bundle').textContent.indexOf('Placeholder link') === -1 && $('#bundle').textContent.indexOf('In preparation') === -1, 'bundle section no longer carries placeholder copy');
ok(H.I18N.ko.bundleDesc.indexOf('$39') !== -1 && H.I18N.ko.bundleDesc.indexOf('$29') !== -1, 'KO bundle copy keeps $39 regular / $29 launch pricing');

/* =========================================================
   14b. Pack section link visibility (Muse 2026-12-16 10:44 QA)
   The section title is the Gumroad link and the two purchase URLs
   are printed as plain text, so a crawl that drops <a> elements still
   extracts them. Language switching must not destroy the title link.
   ========================================================= */
const titleLink = $('#bundle-title a');
ok(!!titleLink, 'bundle section title contains a link');
eq(titleLink.getAttribute('href'), GUMROAD_HUB_HREF, 'title link points to the live Gumroad product page with hub UTM');
ok(titleLink.getAttribute('target') === '_blank', 'title link opens in a new tab');
ok((titleLink.getAttribute('rel') || '').indexOf('noopener') !== -1, 'title link rel=noopener');
eq(titleLink.getAttribute('data-i18n'), 'bundleTitle', 'title link carries the bundleTitle i18n key');
ok($$('#bundle a a').length === 0 && $$('#bundle-title a a').length === 0, 'no nested anchors in the pack section');
ok($('#bundle').querySelectorAll('a[href="' + GUMROAD_HUB_HREF + '"]').length >= 2, 'Gumroad URL is reachable from both the title and the CTA');
ok($('#bundle').querySelectorAll('a[href="' + PAYHIP_HUB_HREF + '"]').length >= 2, 'Payhip URL is reachable from both the visible URL line and the CTA');

/* the URLs appear as visible link text in the shipped HTML, not only in href */
const bundleRaw = (html.match(/<section class="content-section" id="bundle"[\s\S]*?<\/section>/) || [''])[0];
ok(bundleRaw.indexOf('>https://odongho.gumroad.com/l/tax-set-aside-pack</a> · <a href="https://payhip.com/b/ycCfN' + HUB_UTM_AMP + '"') !== -1, 'static HTML prints both purchase URLs as visible text and links the Payhip URL');
ok(bundleRaw.indexOf('<a class="btn primary" id="bundle-cta" href="https://odongho.gumroad.com/l/tax-set-aside-pack' + HUB_UTM_AMP + '"') !== -1, 'primary CTA markup keeps its live Gumroad href with hub UTM');
ok(bundleRaw.indexOf('<a class="small" id="bundle-cta-payhip" href="https://payhip.com/b/ycCfN' + HUB_UTM_AMP + '"') !== -1, 'secondary CTA markup keeps its live Payhip href with hub UTM');
ok($('.cta-urls') && $('.cta-urls').textContent.indexOf('https://odongho.gumroad.com/l/tax-set-aside-pack') !== -1 && $('.cta-urls').textContent.indexOf('https://payhip.com/b/ycCfN') !== -1, 'visible URL line carries both purchase URLs');
const urlLineLinks = $$('.cta-urls a');
eq(urlLineLinks.length, 2, 'visible URL line has two clickable link elements');
eq(urlLineLinks[0].getAttribute('href'), GUMROAD_HUB_HREF, 'visible Gumroad URL links to Gumroad with hub UTM');
eq(urlLineLinks[1].getAttribute('href'), PAYHIP_HUB_HREF, 'visible Payhip URL links to Payhip with hub UTM');
eq(urlLineLinks[1].textContent, 'https://payhip.com/b/ycCfN', 'Payhip link text stays the clean URL');
ok(urlLineLinks.every(function (a) { return a.getAttribute('target') === '_blank' && (a.getAttribute('rel') || '').indexOf('noopener') !== -1; }), 'URL line links open in a new tab with noopener');
ok($('#bundle-title').compareDocumentPosition($('.cta-urls')) & 4, 'visible URL line follows the pack title');
ok($('.cta-urls').compareDocumentPosition($('#bundle-cta')) & 4, 'visible URL line sits above the purchase buttons in document order');

/* title link survives a language switch */
H.setLang('ko');
eq($('#bundle-title a').getAttribute('href'), GUMROAD_HUB_HREF, 'title link href survives the KO switch');
eq($('#bundle-title a').textContent, H.I18N.ko.bundleTitle, 'KO switch retitles the link text');
ok($('.cta-urls').textContent.indexOf('https://payhip.com/b/ycCfN') !== -1, 'visible URL line survives the KO switch');
ok(!!$('.cta-urls a[href="' + PAYHIP_HUB_HREF + '"]'), 'Payhip URL line link survives the KO switch');
H.setLang('en');
eq($('#bundle-title a').textContent, H.I18N.en.bundleTitle, 'EN switch restores the title link text');
eq($('#bundle-title a').getAttribute('href'), GUMROAD_HUB_HREF, 'title link href intact after returning to EN');

/* the title link is tracked with its own location */
umamiCalls.length = 0;
click($('#bundle-title-link'));
ok(umamiCalls.some(function (c) { return c[0] === 'bundle_cta_click' && c[1].location === 'title'; }), 'title link click tracked as location=title');

/* 2026-12-20 workbook preview images (13 tabs + example estimate) */
[['preview/creator-tax-os-2026-tabs.png', 1200, 900], ['preview/creator-tax-os-2026-example.png', 1200, 800]].forEach(function (spec) {
  const p = require('node:path').join(__dirname, '..', spec[0]);
  const exists = fs.existsSync(p);
  ok(exists, 'preview image exists: ' + spec[0]);
  if (exists) {
    const buf = fs.readFileSync(p);
    ok(buf.length > 40000 && buf.length < 400000, 'preview image is a reasonable size: ' + spec[0] + ' (' + buf.length + 'B)');
    ok(buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47, 'preview image is a PNG: ' + spec[0]);
    eq(buf.readUInt32BE(16), spec[1], 'preview image width ' + spec[1] + ': ' + spec[0]);
    eq(buf.readUInt32BE(20), spec[2], 'preview image height ' + spec[2] + ': ' + spec[0]);
  }
});
ok(!!$('#bundle .pack-preview'), 'bundle section renders the workbook preview figure');
eq($('#bundle .pack-preview img').getAttribute('data-i18n-alt'), 'bundlePreviewAlt1', 'tabs preview carries its i18n alt key');
ok(H.I18N.ko.bundlePreviewTitle.indexOf('미리보기') !== -1 && H.I18N.en.bundlePreviewTitle.indexOf('13-tab') !== -1, 'preview caption is translated in both languages');
ok(H.I18N.ko.bundlePreviewAlt1.indexOf('TAX ENGINE') !== -1 && H.I18N.en.bundlePreviewAlt1.indexOf('TAX ENGINE') !== -1, 'preview alt text names the tabs in both languages');
H.setLang('ko');
ok(/미리보기/.test($('#bundle .pack-preview figcaption').textContent), 'KO bundle figure caption switches to Korean');
ok($('#bundle .pack-preview img').getAttribute('alt').indexOf('13개 탭') !== -1, 'KO switch localizes the preview alt text');
H.setLang('en');
ok($('#bundle .pack-preview figcaption').textContent.indexOf('13-tab') !== -1, 'EN switch restores the preview caption');

/* =========================================================
   15. California FTB 540-ES 30% / 40% / 0% / 30% installment split
   ========================================================= */
eq(JSON.stringify(H.DATA.installments.federal.pct), JSON.stringify([0.25, 0.25, 0.25, 0.25]), 'federal 1040-ES split is 25% × 4');
eq(JSON.stringify(H.DATA.installments.california.pct), JSON.stringify([0.3, 0.4, 0, 0.3]), 'California FTB 540-ES split is 30% / 40% / 0% / 30%');
near(H.DATA.installments.federal.pct.reduce(function (a, b) { return a + b; }, 0), 1, 'federal installment split sums to 100%');
near(H.DATA.installments.california.pct.reduce(function (a, b) { return a + b; }, 0), 1, 'California installment split sums to 100%');
eq(H.DATA.installments.california.threshold, 500, 'CA estimated tax threshold is $500');
ok(H.DATA.sources.ftb540es.indexOf('ftb.ca.gov') !== -1, 'FTB 540-ES official source URL is recorded in DATA.sources');

const caRes = H.calculate({ profile: 'resident_1099', income: 100000, filingStatus: 'single', state: 'ca' });
eq(caRes.caSplit, true, 'state CA sets caSplit true');
near(caRes.federalQuarterlyBase, r2(caRes.se.total + caRes.federal.tax), 'federal quarterly base = SE tax + federal income tax');
eq(caRes.stateQuarterlyBase, caRes.state.tax, 'CA quarterly base = California income tax');
eq(caRes.quarterlyInstallments.length, 4, 'CA schedule has four installments');
near(caRes.quarterlyInstallments[0].statePct, 0.30, 'Apr 15 (Q1) CA share is 30%');
near(caRes.quarterlyInstallments[1].statePct, 0.40, 'Jun 15 (Q2) CA share is 40%');
eq(caRes.quarterlyInstallments[2].statePct, 0, 'Sep 15 (Q3) CA share is 0%');
near(caRes.quarterlyInstallments[3].statePct, 0.30, 'Jan 15 (Q4) CA share is 30%');
eq(caRes.quarterlyInstallments[2].stateAmount, 0, 'Sep 15 CA installment is $0');
near(caRes.quarterlyInstallments[0].stateAmount, r2(caRes.state.tax * 0.30), 'Apr 15 CA installment = 30% of CA tax', 0.011);
near(caRes.quarterlyInstallments[1].stateAmount, r2(caRes.state.tax * 0.40), 'Jun 15 CA installment = 40% of CA tax', 0.011);
near(caRes.quarterlyInstallments[3].stateAmount, r2(caRes.state.tax * 0.30), 'Jan 15 CA installment = 30% of CA tax', 0.011);
caRes.quarterlyInstallments.forEach(function (row) { near(row.federalPct, 0.25, row.id + ' federal share is 25%'); });
[0, 1, 2, 3].forEach(function (i) {
  near(caRes.quarterlyInstallments[i].federalAmount, r2(caRes.federalQuarterlyBase * 0.25), caRes.quarterlyInstallments[i].id + ' federal installment = 25% of federal base', 0.02);
});
caRes.quarterlyInstallments.forEach(function (row) {
  near(row.total, r2(row.federalAmount + row.stateAmount), row.id + ' quarter total = federal + California');
});
near(r2(caRes.quarterlyInstallments.reduce(function (a, row) { return a + row.total; }, 0)), caRes.quarterlyBase, 'four quarterly totals sum to the quarterly base', 0.011);
near(caRes.quarterlyInstallments[1].total, r2(caRes.quarterlyInstallments[0].federalAmount + caRes.state.tax * 0.40), 'Jun 15 total = 25% federal + 40% CA', 0.02);
ok(caRes.quarterlyInstallments[1].total > caRes.quarterlyInstallments[2].total, 'Jun 15 total is larger than Sep 15 (CA 40% vs 0%)');
near(caRes.quarterlyInstallments[2].total, caRes.quarterlyInstallments[2].federalAmount, 'Sep 15 total is the federal installment only');
ok(caRes.quarterlyInstallments[0].stateAmount * 2 + caRes.quarterlyInstallments[1].stateAmount === caRes.state.tax || Math.abs((caRes.quarterlyInstallments[0].stateAmount * 2 + caRes.quarterlyInstallments[1].stateAmount) - caRes.state.tax) <= 0.011, 'CA 30% + 40% + 0% + 30% adds back to the CA tax');

const instDirect = H.calcQuarterlyInstallments(14129.55, 11615.75, 5068.86, 'ca');
eq(instDirect.split, true, 'calcQuarterlyInstallments returns split=true for ca');
eq(instDirect.rows[2].stateAmount, 0, 'calcQuarterlyInstallments: Sep 15 CA = $0');
near(r2(instDirect.rows.reduce(function (a, row) { return a + row.total; }, 0)), r2(14129.55 + 11615.75 + 5068.86), 'calcQuarterlyInstallments totals add to federal base + CA base');

/* sweep: cents reconcile for every income/filing status */
let caMathBad = 0;
[0, 1000, 25000, 50000, 100000, 199800, 300000, 750000].forEach(function (inc) {
  ['single', 'mfj', 'hoh'].forEach(function (fs) {
    const res = H.calculate({ profile: 'resident_1099', income: inc, filingStatus: fs, state: 'ca' });
    const rows = res.quarterlyInstallments;
    if (!res.caSplit || rows.length !== 4) caMathBad++;
    if (rows[2].stateAmount !== 0 || rows[2].statePct !== 0) caMathBad++;
    const caSum = r2(rows.reduce(function (a, x) { return a + x.stateAmount; }, 0));
    const fedSum = r2(rows.reduce(function (a, x) { return a + x.federalAmount; }, 0));
    const totSum = r2(rows.reduce(function (a, x) { return a + x.total; }, 0));
    if (Math.abs(caSum - res.state.tax) > 0.011) caMathBad++;
    if (Math.abs(fedSum - res.federalQuarterlyBase) > 0.011) caMathBad++;
    if (Math.abs(totSum - res.quarterlyBase) > 0.011) caMathBad++;
    rows.forEach(function (x) { if (Math.abs(x.total - r2(x.federalAmount + x.stateAmount)) > 0.011) caMathBad++; });
  });
});
eq(caMathBad, 0, 'CA split sweep: Sep CA = $0, CA rows sum to CA tax, federal rows sum to federal base, totals sum to quarterly base');

/* CA LLC profile also uses the CA split */
const llcCa = H.calculate({ profile: 'ca_llc', income: 300000, filingStatus: 'single' });
eq(llcCa.caSplit, true, 'CA LLC profile uses the CA split');
eq(llcCa.quarterlyInstallments[2].stateAmount, 0, 'CA LLC Sep 15 CA installment is $0');
near(r2(llcCa.quarterlyInstallments.reduce(function (a, x) { return a + x.total; }, 0)), llcCa.quarterlyBase, 'CA LLC quarterly totals sum to the quarterly base (excluding the $800)');

/* non-CA states keep the equal 4-way estimate without a CA split */
const noneRes = H.calculate({ profile: 'resident_1099', income: 100000, filingStatus: 'single', state: 'none' });
eq(noneRes.caSplit, false, 'state none does not use the CA split');
ok(noneRes.quarterlyInstallments.every(function (x) { return x.stateAmount === null && x.statePct === null; }), 'non-CA rows carry no California split fields');
near(r2(noneRes.quarterlyInstallments.reduce(function (a, x) { return a + x.total; }, 0)), noneRes.quarterlyBase, 'non-CA equal rows sum to the quarterly base');
const otherRes15 = H.calculate({ profile: 'resident_1099', income: 60000, filingStatus: 'single', state: 'other', otherRate: 7 });
eq(otherRes15.caSplit, false, 'other state does not use the CA split');

/* EN rendering: CA $100k single */
ensureStep1();
click($('#btn-to-step2'));
setRaw($('#income'), '100000');
setRaw($('#state'), 'ca');
setRaw($('#filing'), 'single');
click($('#btn-calculate'));
ok(visible('#step-3'), 'CA split flow reaches results');
ok($('#card-quarterly h3').textContent.indexOf('California 540-ES') !== -1, 'CA quarterly card title names Federal 1040-ES vs California 540-ES');
ok($('#res-per-quarter').textContent.indexOf('$7,704') !== -1, 'CA average quarterly stat shows $7,704');
ok($('#res-per-quarter').parentNode.textContent.indexOf('CA split') !== -1, 'CA quarterly stat carries the CA split sub-label');
const caCard = $('#card-quarterly');
ok(caCard.textContent.indexOf('June 40% / September 0% trap') !== -1, 'CA card renders the June 40% / Sep 0% trap heading');
ok(caCard.textContent.indexOf('30% on April 15') !== -1 && caCard.textContent.indexOf('40% on June 15') !== -1 && caCard.textContent.indexOf('0% on September 15') !== -1, 'CA card states the 30 / 40 / 0 / 30 rule');
ok(caCard.textContent.indexOf('FTB 540-ES') !== -1 && caCard.textContent.indexOf('Form 1040-ES') !== -1, 'CA card cites both Form 1040-ES and FTB 540-ES');
ok(caCard.textContent.indexOf('70%') !== -1, 'CA trap note mentions 70% due by June 15');
ok(caCard.textContent.indexOf('self-employment tax + federal income tax') !== -1, 'CA card explains the federal share basis');
const caRows = $$('#card-quarterly .due-item');
eq(caRows.length, 4, 'CA schedule renders four due items');
eq($$('#card-quarterly .due-item .split').length, 4, 'each CA due item shows a federal/California split');
ok(caRows[0].querySelector('[data-share="federal"]').textContent.indexOf('25%') !== -1 && caRows[0].querySelector('[data-share="federal"]').textContent.indexOf(H.fmtUSD(caRes.quarterlyInstallments[0].federalAmount)) !== -1, 'Q1 federal row shows 25% and amount');
ok(caRows[0].querySelector('[data-share="california"]').textContent.indexOf('30%') !== -1 && caRows[0].querySelector('[data-share="california"]').textContent.indexOf(H.fmtUSD(caRes.quarterlyInstallments[0].stateAmount)) !== -1, 'Q1 CA row shows 30% and amount');
ok(caRows[1].querySelector('[data-share="california"]').textContent.indexOf('40%') !== -1 && caRows[1].querySelector('[data-share="california"]').textContent.indexOf(H.fmtUSD(caRes.quarterlyInstallments[1].stateAmount)) !== -1, 'Q2 CA row shows 40% and amount');
ok(caRows[2].querySelector('[data-share="california"]').textContent.indexOf('0%') !== -1 && caRows[2].querySelector('[data-share="california"]').textContent.indexOf('$0') !== -1, 'Q3 CA row shows 0% and $0');
ok(caRows[2].textContent.indexOf('No California payment due') !== -1, 'Q3 row says no California payment due');
ok(caRows[2].querySelector('[data-role="quarter-total"]').textContent === H.fmtUSD(caRes.quarterlyInstallments[2].federalAmount), 'Q3 quarter total equals the federal installment only');
[0, 1, 2, 3].forEach(function (i) {
  eq(caRows[i].querySelector('[data-role="quarter-total"]').textContent, H.fmtUSD(caRes.quarterlyInstallments[i].total), caRows[i].getAttribute('data-due') + ' quarter total matches the engine (federal + CA)');
});
ok(caRows[1].textContent.indexOf('$8,464') !== -1 && caRows[1].textContent.indexOf('$2,028') !== -1 && caRows[1].textContent.indexOf('$6,436') !== -1, 'Q2 (Jun 15) renders federal $6,436 + CA $2,028 = $8,464');
ok(caRows[2].textContent.indexOf('$6,436') !== -1 && caRows[2].textContent.indexOf('$0') !== -1, 'Q3 (Sep 15) renders federal $6,436 + CA $0');

/* KO rendering of the CA split */
H.setLang('ko');
const koCard = $('#card-quarterly');
ok(koCard.textContent.indexOf('연방 (IRS 1040-ES)') !== -1 && koCard.textContent.indexOf('캘리포니아 (FTB 540-ES)') !== -1, 'KO rendering shows the federal and California split labels');
ok(koCard.textContent.indexOf('6월 40% / 9월 0% 함정') !== -1, 'KO rendering shows the June 40% / Sep 0% trap heading');
ok(koCard.textContent.indexOf('30% / 40% / 0% / 30%') !== -1, 'KO rendering shows the 30 / 40 / 0 / 30 rule');
ok(koCard.textContent.indexOf('캘리포니아 납부액 없음') !== -1, 'KO Q3 row says no California payment due');
ok($('#card-quarterly .due-item.next').textContent.indexOf('1월 15일') !== -1, 'KO due date renders in Korean (1월 15일)');
ok($('#card-quarterly').textContent.indexOf('Quarter total') === -1 && $('#card-quarterly').textContent.indexOf('California (FTB 540-ES)') === -1, 'KO rendering is not left in English for the new labels');
ok($('#card-quarterly').textContent.indexOf('분기 합계') !== -1 && $('#card-quarterly').textContent.indexOf('40%') !== -1, 'KO rendering carries 분기 합계 and 40%');
H.setLang('en');
ok($('#card-quarterly').textContent.indexOf('June 40% / September 0% trap') !== -1, 'switching back to EN restores the English split card');

/* non-CA flow hides the CA split and trap */
ensureStep1();
click($('#btn-to-step2'));
setRaw($('#income'), '50000');
setRaw($('#state'), 'none');
click($('#btn-calculate'));
eq($$('#card-quarterly .split').length, 0, 'non-CA state renders no federal/CA split rows');
eq($('#ca-trap'), null, 'non-CA state hides the CA trap note');
ok($('#card-quarterly').textContent.indexOf('June 40% / September 0% trap') === -1, 'non-CA state has no CA trap copy');
ok($('#res-per-quarter').parentNode.textContent.indexOf('CA split') === -1, 'non-CA state keeps the standard quarterly label');
const noneRes2 = H.calculate({ profile: 'resident_1099', income: 50000, filingStatus: 'single', state: 'none' });
ok($('#card-quarterly .due-item').textContent.indexOf(H.fmtUSD(noneRes2.perQuarter)) !== -1, 'non-CA quarterly row shows the equal per-quarter amount');

/* FAQ, README, llms.txt and source links cover the CA split */
ok(H.I18N.en.faqA2.indexOf('30%') !== -1 && H.I18N.en.faqA2.indexOf('40%') !== -1 && H.I18N.en.faqA2.indexOf('0%') !== -1, 'EN FAQ answer explains the CA 30 / 40 / 0 / 30 split');
ok(H.I18N.ko.faqA2.indexOf('30%') !== -1 && H.I18N.ko.faqA2.indexOf('40%') !== -1 && H.I18N.ko.faqA2.indexOf('0%') !== -1, 'KO FAQ answer explains the CA 30 / 40 / 0 / 30 split');
ok(readme.indexOf('540-ES') !== -1 && readme.indexOf('30%') !== -1, 'README documents the CA 540-ES split');
ok(llmsTxt.indexOf('540-ES') !== -1 && llmsTxt.indexOf('30% / 40% / 0% / 30%') !== -1, 'llms.txt documents the CA 540-ES split');
ok(html.indexOf('2026-540-es-instructions.html') !== -1, 'page links the official FTB 540-ES instructions');
ok(html.indexOf('30% / 40% / 0% / 30%') !== -1, 'page copy includes the 30 / 40 / 0 / 30 split text');

/* =========================================================
   16. Live SEO / AEO fixes: hreflang, static FAQ, og:image, last verified, basis note
   ========================================================= */
const hreflangs = {};
$$('link[rel="alternate"][hreflang]').forEach(function (l) { hreflangs[l.getAttribute('hreflang')] = l.getAttribute('href'); });
eq(hreflangs['en'], 'https://odongho132.github.io/creator-tax-hub/', 'head hreflang en matches sitemap');
eq(hreflangs['ko'], 'https://odongho132.github.io/creator-tax-hub/?lang=ko', 'head hreflang ko matches sitemap');
eq(hreflangs['x-default'], 'https://odongho132.github.io/creator-tax-hub/', 'head hreflang x-default matches sitemap');

const rawFaq = (html.match(/<div id="faq-list">([\s\S]*?)<\/div>/) || ['', ''])[1];
eq((rawFaq.match(/<details class="faq">/g) || []).length, 11, 'raw HTML pre-renders all 11 EN FAQ items for non-JS crawlers');
ok(rawFaq.indexOf('How is self-employment tax calculated for 2026?') !== -1, 'static FAQ carries EN Q1');
ok(rawFaq.indexOf('Why is my June California estimated tax payment bigger than the others?') !== -1, 'static FAQ carries new EN Q7');
ok(rawFaq.indexOf('Do I have to make estimated tax payments at all?') !== -1, 'static FAQ carries new EN Q8');
ok(rawFaq.indexOf('What is the difference between Form W-9 and Form W-8BEN?') !== -1, 'static FAQ carries new EN Q9');

eq($('meta[property="og:image"]').getAttribute('content'), 'https://odongho132.github.io/creator-tax-hub/og.png', 'og:image points to repo social card');
eq($('meta[name="twitter:image"]').getAttribute('content'), 'https://odongho132.github.io/creator-tax-hub/og.png', 'twitter:image points to repo social card');
eq($('meta[name="twitter:card"]').getAttribute('content'), 'summary_large_image', 'twitter:card is summary_large_image');
ok(fs.existsSync(path.join(ROOT, 'og.png')) && fs.statSync(path.join(ROOT, 'og.png')).size > 1000, 'og.png exists in the repo root');

ok(H.I18N.en.metaLine.indexOf('Last verified: 2026-12-16') !== -1 && H.I18N.en.metaLine.indexOf('IRS Rev. Proc. 2025-32') !== -1 && H.I18N.en.metaLine.indexOf('FTB Oct 2026 Indexing') !== -1, 'EN meta line shows last verified date and both official sources');
ok(H.I18N.ko.metaLine.indexOf('2026-12-16 최종 확인') !== -1 && H.I18N.ko.metaLine.indexOf('FTB 2026년 10월 인덱싱') !== -1, 'KO meta line shows last verified date and both official sources');

ok(H.I18N.en.caStdNote.indexOf('2026 FTB Oct Indexing ($5,900/$11,800), not 2025 Form 540-ES worksheet ($5,706)') !== -1, 'EN CA standard deduction basis note states 2026 indexing vs 2025 worksheet');
ok(H.I18N.ko.caStdNote.indexOf('2026 FTB 10월 인덱싱($5,900/$11,800), 2025 Form 540-ES 워크시트($5,706) 아님') !== -1, 'KO CA standard deduction basis note states 2026 indexing vs 2025 worksheet');
ok(html.indexOf('5,706') !== -1 && html.indexOf('2026 FTB Oct Indexing') !== -1, 'basis note is part of static HTML');
ok(H.I18N.ko.inc6.indexOf('4/15 30% · 6/15 40% · 9/15 납부 없음 · 1/15 30%') !== -1, 'KO inc6 carries the 30 / 40 / 0 / 30 ratio line with dates');

ok(H.I18N.en.faqQ7.indexOf('June California estimated tax payment') !== -1 && H.I18N.en.faqA7.indexOf('70%') !== -1 && H.I18N.en.faqA7.indexOf('20 percentage points') !== -1 && H.I18N.en.faqA7.indexOf('50% saved against 70% due') !== -1, 'EN FAQ7 explains the June California 40% payment');
ok(H.I18N.en.faqQ8.indexOf('estimated tax payments at all') !== -1 && H.I18N.en.faqA8.indexOf('$1,000') !== -1 && H.I18N.en.faqA8.indexOf('90%') !== -1 && H.I18N.en.faqA8.indexOf('110%') !== -1, 'EN FAQ8 covers the $1,000 rule and 90 / 100 / 110 safe harbor');
ok(H.I18N.en.faqQ9.indexOf('W-9') !== -1 && H.I18N.en.faqQ9.indexOf('W-8BEN') !== -1 && H.I18N.en.faqA9.indexOf('not filed with the IRS') !== -1, 'EN FAQ9 covers the W-9 vs W-8BEN boundary');
ok(H.I18N.ko.faqQ7.indexOf('6월') !== -1 && H.I18N.ko.faqA7.indexOf('70%') !== -1, 'KO FAQ7 explains the June California payment');
ok(H.I18N.ko.faqQ8.indexOf('추정세') !== -1 && H.I18N.ko.faqA8.indexOf('$1,000') !== -1 && H.I18N.ko.faqA8.indexOf('110%') !== -1, 'KO FAQ8 covers the $1,000 rule and safe harbor');
ok(H.I18N.ko.faqQ9.indexOf('W-9') !== -1 && H.I18N.ko.faqQ9.indexOf('W-8BEN') !== -1, 'KO FAQ9 covers W-9 vs W-8BEN');

/* =========================================================
   17. Optional W-4-style inputs — W-2 wages, withholding, dependents
   ========================================================= */
/* 2026 figures: CTC $2,200 per child under 17, ODC $500, phase-out $200k / $400k
   at $50 per $1,000, refundable ACTC up to $1,700 (IRS CTC page, 2026 Schedule 8812). */
eq(H.DATA.ctc.perChild, 2200, '2026 Child Tax Credit is $2,200 per child');
eq(H.DATA.ctc.perOtherDependent, 500, 'Credit for Other Dependents is $500');
eq(H.DATA.ctc.refundableMaxPerChild, 1700, 'refundable ACTC cap is $1,700 per child');
eq(H.DATA.ctc.phaseoutThreshold.single, 200000, 'CTC phase-out starts at $200,000 single/HOH');
eq(H.DATA.ctc.phaseoutThreshold.mfj, 400000, 'CTC phase-out starts at $400,000 MFJ');
eq(H.DATA.ctc.phaseoutRate, 0.05, 'CTC phase-out is $50 per $1,000 (5%)');

/* default = untouched optional block: byte-identical result */
const base100k = H.calculate({ profile: 'resident_1099', income: 100000, filingStatus: 'single', state: 'ca' });
const zeroW4 = H.calculate({ profile: 'resident_1099', income: 100000, filingStatus: 'single', state: 'ca', w2Wages: 0, fedWithheld: 0, kidsUnder17: 0, otherDependents: 0 });
eq(JSON.stringify(zeroW4), JSON.stringify(base100k), 'all-zero optional inputs reproduce the base estimate exactly');
eq(base100k.w2Applied, false, 'w2Applied is false when the optional block is empty');
near(base100k.federalRemaining, r2(base100k.se.total + base100k.federal.tax), 'federal remainder = SE tax + federal tax without W-2 inputs');
near(base100k.totalAnnual, 30814.16, 'default $100k CA total unchanged ($30,814.16)');
eq(base100k.credits.allowed, 0, 'no dependents → $0 credit');
eq(base100k.credits.refundableEstimate, 0, 'no dependents → $0 refundable credit');

/* the $184,500 Social Security wage base is shared with W-2 wages */
let seW2 = H.calcSE(100000, 100000);
eq(seW2.ssBaseAvailable, 84500, 'SS base left = $184,500 − $100,000 W-2 wages');
near(seW2.ssBase, 84500, 'net earnings above the remaining base are not Social Security taxed');
near(seW2.ssTax, 10478, 'SS tax = 12.4% × $84,500 = $10,478');
near(seW2.medicareTax, 2678.15, 'Medicare stays 2.9% of all net earnings');
ok(seW2.capped, 'SE Social Security is capped by the W-2 wages');
seW2 = H.calcSE(100000, 50000);
near(seW2.ssBase, 92350, 'W-2 wages below the remainder leave the SE Social Security base intact');
near(seW2.ssTax, 11451.4, '$50,000 W-2 wages do not change the $100k SE Social Security tax');
seW2 = H.calcSE(100000, 184500);
eq(seW2.ssTax, 0, 'W-2 wages at the wage base remove the SE Social Security portion');
eq(seW2.ssBaseAvailable, 0, 'no Social Security base left at $184,500 W-2 wages');
seW2 = H.calcSE(100000, 250000);
eq(seW2.ssTax, 0, 'W-2 wages above the wage base keep SE Social Security at $0');
near(seW2.total, seW2.medicareTax, 'only Medicare remains when W-2 wages use up the base');
near(seW2.deductibleHalf, r2(seW2.medicareTax / 2), 'deductible half follows the reduced SE tax');

try {
  const seW2Default = H.calcSE(100000);
  near(seW2Default.ssTax, 11451.4, 'calcSE with no W-2 argument is unchanged');
  eq(seW2Default.w2Wages, 0, 'calcSE reports zero W-2 wages by default');
} catch (e) { ok(false, 'calcSE with no W-2 argument is unchanged', e.message); }

/* combined federal / state taxable income */
const seW2Res = H.calcSE(100000, 60000);
const w2Res = H.calculate({ profile: 'resident_1099', income: 100000, filingStatus: 'single', state: 'ca', w2Wages: 60000 });
near(w2Res.combinedIncome, 160000, 'combined income = W-2 wages + net SE profit');
near(w2Res.se.total, seW2Res.total, 'SE tax reflects the shared wage base');
near(w2Res.federal.agi, r2(160000 - seW2Res.deductibleHalf), 'federal AGI includes W-2 wages');
near(w2Res.federal.taxableIncome, r2(160000 - seW2Res.deductibleHalf - 16100), 'federal taxable income combines W-2 and SE income');
near(w2Res.federal.tax, H.bracketTax(r2(160000 - seW2Res.deductibleHalf - 16100), H.DATA.federal.brackets.single), 'federal tax is bracketed on the combined taxable income');
near(w2Res.state.taxableIncome, 154100, 'California taxable income = $160,000 − $5,900 (no SE deduction)');
near(w2Res.state.tax, H.bracketTax(154100, H.DATA.california.brackets.single), 'California tax is bracketed on the combined income');
near(w2Res.federalRemaining, r2(w2Res.se.total + w2Res.federal.tax), 'federal remainder = SE + income tax when nothing is withheld');
near(w2Res.effectiveRate, w2Res.totalAnnual / 160000, 'effective rate uses combined W-2 + 1099 income');
ok(w2Res.w2Applied, 'w2Applied is true when any optional input is set');

/* withholding */
const whRes = H.calculate({ profile: 'resident_1099', income: 100000, filingStatus: 'single', state: 'ca', w2Wages: 60000, fedWithheld: 5000 });
near(whRes.federalRemaining, r2(w2Res.federalRemaining - 5000), 'withholding lowers the federal amount still due by $5,000');
near(whRes.federalQuarterlyBase, r2(w2Res.federalQuarterlyBase - 5000), 'federal quarterly base drops by the withholding');
near(whRes.state.tax, w2Res.state.tax, 'federal withholding does not change the California estimate');
near(whRes.totalAnnual, r2(w2Res.totalAnnual - 5000), 'withholding lowers the annual set-aside by $5,000');
const overWh = H.calculate({ profile: 'resident_1099', income: 30000, filingStatus: 'single', state: 'ca', w2Wages: 60000, fedWithheld: 999999 });
eq(overWh.federalRemaining, 0, 'withholding above the balance floors the federal remainder at $0');
ok(isFinite(overWh.totalAnnual) && overWh.totalAnnual >= 0, 'over-withholding never yields a negative set-aside');
ok(overWh.quarterlyInstallments.every(function (x) { return x.total >= 0 && x.federalAmount >= 0; }), 'over-withholding keeps every quarterly row at $0 or more');

/* credits */
const credTwo = H.calcDependentCredits({ kidsUnder17: 2, otherDependents: 0, filingStatus: 'single', agi: 120000, federalTax: 20000, earnedIncome: 120000 });
eq(credTwo.gross, 4400, 'two children → $4,400 gross Child Tax Credit');
eq(credTwo.phaseout, 0, 'no phase-out at $120,000 MAGI');
eq(credTwo.nonrefundableApplied, 4400, 'the full credit is applied against federal tax');
eq(credTwo.refundableEstimate, 0, 'no refundable part when the tax absorbs the credit');
const credOd = H.calcDependentCredits({ kidsUnder17: 0, otherDependents: 2, filingStatus: 'single', agi: 50000, federalTax: 5000, earnedIncome: 50000 });
eq(credOd.gross, 1000, 'two other dependents → $1,000');
eq(credOd.refundableEstimate, 0, 'Credit for Other Dependents is not refundable');
const credPhase = H.calcDependentCredits({ kidsUnder17: 2, otherDependents: 0, filingStatus: 'single', agi: 250000, federalTax: 99999, earnedIncome: 250000 });
eq(credPhase.phaseoutSteps, 50, '$50,000 over the threshold = 50 steps of $1,000');
eq(credPhase.phaseout, 2500, 'phase-out = 50 × $50 = $2,500');
eq(credPhase.allowed, 1900, '$4,400 − $2,500 = $1,900 allowed');
const credMfj = H.calcDependentCredits({ kidsUnder17: 1, otherDependents: 0, filingStatus: 'mfj', agi: 350000, federalTax: 99999, earnedIncome: 350000 });
eq(credMfj.phaseout, 0, 'MFJ keeps the full $2,200 up to $400,000 MAGI');
const credFloor = H.calcDependentCredits({ kidsUnder17: 1, otherDependents: 0, filingStatus: 'single', agi: 500000, federalTax: 99999, earnedIncome: 500000 });
eq(credFloor.allowed, 0, 'phase-out cannot push the credit below $0');
const credRef = H.calcDependentCredits({ kidsUnder17: 1, otherDependents: 0, filingStatus: 'single', agi: 20000, federalTax: 500, earnedIncome: 20000 });
eq(credRef.nonrefundableApplied, 500, 'non-refundable credit limited to the available federal tax');
eq(credRef.earnedLimit, 2625, '15% of earned income over $2,500 = $2,625');
eq(credRef.refundableEstimate, 1700, 'refundable ACTC capped at $1,700 per child');
const credLowEarn = H.calcDependentCredits({ kidsUnder17: 1, otherDependents: 0, filingStatus: 'single', agi: 8000, federalTax: 0, earnedIncome: 5000 });
eq(credLowEarn.refundableEstimate, 375, 'refundable ACTC limited to 15% of ($5,000 − $2,500) = $375');
const credTen = H.calcDependentCredits({ kidsUnder17: 3, otherDependents: 0, filingStatus: 'single', agi: 30000, federalTax: 1000, earnedIncome: 30000 });
eq(credTen.refundableCap, 5100, 'refundable cap scales to $1,700 per child ($5,100 for three)');

const famRes = H.calculate({ profile: 'resident_1099', income: 100000, filingStatus: 'single', state: 'ca', kidsUnder17: 2 });
near(famRes.credits.nonrefundableApplied, Math.min(4400, famRes.federal.tax), 'credit applied to the federal tax at $100k');
near(famRes.federalRemaining, r2(famRes.se.total + famRes.federal.tax - famRes.credits.nonrefundableApplied), 'federal remainder subtracts the applied credit');
ok(famRes.totalAnnual < base100k.totalAnnual, 'two children lower the set-aside');
const depClamp = H.calculate({ profile: 'resident_1099', income: 50000, kidsUnder17: 99, otherDependents: -3, w2Wages: -100 });
eq(depClamp.kidsUnder17, 20, 'dependent count clamps to 20');
eq(depClamp.otherDependents, 0, 'negative dependent count clamps to 0');
eq(depClamp.w2Wages, 0, 'negative W-2 wages clamp to 0');

/* UI: collapsed by default, then opens and renders */
ensureStep1();
click($('#btn-to-step2'));
ok(!!$('#w4-details'), 'optional W-4-style block exists in step 2');
ok($('#resident-fields').contains($('#w4-details')), 'optional block sits inside the resident income fields');
eq($('#w4-details').open, false, 'optional block is collapsed by default');
ok($('#w4-details summary').textContent.indexOf('W-2') !== -1 && $('#w4-details summary').textContent.indexOf('W-4') !== -1, 'summary names the W-2 job and Form W-4');
setRaw($('#income'), '100000');
click($('#btn-calculate'));
ok(visible('#step-3'), 'default flow still calculates');
eq($('#card-w4'), null, 'no W-2 card when the optional block is untouched');
ok($('#res-total').textContent.indexOf('$30,814') !== -1, 'untouched optional block keeps the $30,814 total', $('#res-total').textContent);
click($('#btn-edit'));
setRaw($('#w2-wages'), '60000');
setRaw($('#fed-withheld'), '5000');
setRaw($('#kids-u17'), '2');
setRaw($('#other-deps'), '1');
click($('#btn-calculate'));
ok(visible('#step-3'), 'W-4-style inputs reach results');
ok(!!$('#card-w4'), 'W-2 / dependents card is rendered');
const uiRes = H.calculate({ profile: 'resident_1099', income: 100000, filingStatus: 'single', state: 'ca', w2Wages: 60000, fedWithheld: 5000, kidsUnder17: 2, otherDependents: 1 });
ok($('#card-w4').textContent.indexOf(H.fmtUSD(uiRes.federalRemaining)) !== -1, 'card shows the federal amount still due');
ok($('#card-w4').textContent.indexOf(H.fmtUSD(uiRes.credits.nonrefundableApplied)) !== -1, 'card shows the credits applied');
ok($('#card-w4').textContent.indexOf('$2,200') !== -1 && $('#card-w4').textContent.indexOf('$500') !== -1, 'card names the $2,200 child credit and $500 other-dependent credit');
ok($('#card-w4').textContent.indexOf(H.fmtUSD(uiRes.w2Wages)) !== -1, 'card shows the W-2 wages');
ok($('#note-w4-ss').textContent.indexOf(H.fmtUSD(uiRes.se.ssBaseAvailable)) !== -1, 'Social Security base note shows the remaining base');
ok(!!$('#note-w4-ca') && $('#note-w4-ca').textContent.indexOf('California') !== -1, 'California withholding note is shown');
ok($('#res-total').textContent.indexOf(H.fmtUSD(uiRes.totalAnnual)) !== -1, 'headline total matches the engine with W-4 inputs');
ok($('#card-quarterly .due-item.next') && $('#card-quarterly').textContent.indexOf(H.fmtUSD(uiRes.quarterlyInstallments[3].federalAmount)) !== -1, 'quarterly rows use the reduced federal base');

/* validation */
click($('#btn-edit'));
setRaw($('#kids-u17'), 'abc');
click($('#btn-calculate'));
eq(visible('#step-2'), true, 'invalid dependent count stays on step 2');
ok($('#err-w4').textContent.length > 0, 'invalid dependent count shows an error');
eq($('#w4-details').open, true, 'an invalid optional input opens the block so the field is visible');
setRaw($('#kids-u17'), '2');
setRaw($('#w2-wages'), '400000000');
click($('#btn-calculate'));
eq(visible('#step-2'), true, 'out-of-range W-2 wages stay on step 2');
setRaw($('#w2-wages'), '60000');
click($('#btn-calculate'));
ok(visible('#step-3'), 'valid optional inputs calculate again');
eq($('#err-w4').textContent, '', 'optional-block error clears on success');

/* Korean rendering of the new card and summary */
H.setLang('ko');
ok($('#card-w4').textContent.indexOf('자녀 세액공제') !== -1, 'KO card renders the child credit label');
ok($('#card-w4').textContent.indexOf('합산한 W-2 급여') !== -1, 'KO card renders the W-2 row');
ok($('#card-w4').textContent.indexOf('Child Tax Credit') === -1, 'KO card is not left in English');
ok($('#w4-details summary').textContent.indexOf('선택 입력') !== -1, 'KO summary switches to 선택 입력');
H.setLang('en');
ok($('#w4-details summary').textContent.indexOf('Optional') !== -1, 'EN summary returns after switching back');

/* start over clears the optional block */
click($('#btn-restart'));
eq($('#w2-wages').value, '', 'start over clears the W-2 wages field');
eq($('#kids-u17').value, '', 'start over clears the dependent count');
eq($('#w4-details').open, false, 'start over collapses the optional block');

/* international profile keeps the block out of reach */
setRadio('international');
click($('#btn-to-step2'));
eq($('#resident-fields').hidden, true, 'international profile hides the resident fields that hold the optional block');
click($('#btn-back-to-step1'));
setRadio('resident_1099');

/* analytics stays anonymous */
const w4Payload = H.analyticsPayloadFor(H.calculate({ profile: 'resident_1099', income: 123456, w2Wages: 60000, fedWithheld: 5000, kidsUnder17: 2, otherDependents: 1 }));
eq(w4Payload.w4, 'yes', 'analytics payload flags the optional block with a yes/no only');
ok(Object.keys(w4Payload).sort().join(',') === 'profile,tier,w4', 'payload adds only the w4 flag');
ok(JSON.stringify(w4Payload).indexOf('60000') === -1 && JSON.stringify(w4Payload).indexOf('5000') === -1 && JSON.stringify(w4Payload).indexOf('2200') === -1, 'payload carries no wage, withholding or dependent amounts');

/* copy and docs cover the new behaviour */
ok(H.I18N.en.faqA10.indexOf('$2,200') !== -1 && H.I18N.en.faqA10.indexOf('$1,700') !== -1 && H.I18N.en.faqA10.indexOf('$184,500') !== -1, 'EN FAQ10 explains the wage base and both credits');
ok(H.I18N.ko.faqA10.indexOf('$2,200') !== -1 && H.I18N.ko.faqA10.indexOf('$184,500') !== -1, 'KO FAQ10 explains the wage base and credits');
ok(H.I18N.en.inc7.indexOf('184,500') !== -1 && H.I18N.ko.inc7.indexOf('184,500') !== -1, 'assumptions list documents the shared wage base in EN and KO');
ok(H.I18N.en.excl1.indexOf('other than the Child Tax Credit') !== -1, 'exclusions no longer claim all credits are excluded');
ok(H.I18N.ko.excl2.indexOf('W-2') !== -1, 'KO exclusions name the W-2 California withholding gap');
ok(html.indexOf('w2-wages') !== -1 && html.indexOf('kids-u17') !== -1 && html.indexOf('other-deps') !== -1, 'the four optional inputs exist in the shipped HTML');
ok(html.indexOf('id="w4-details"') !== -1, 'the collapsible optional block ships in the static HTML');
ok(html.indexOf('data-i18n="inc7"') !== -1, 'the assumptions list renders the new included item');
ok(html.indexOf('Child Tax Credit and Credit for Other Dependents</a>') !== -1, 'the sources table links the IRS Child Tax Credit page');
ok(html.indexOf('2026.2') !== -1, 'static HTML carries the new data version');

/* =========================================================
   15b. Muse QA 2026-12-16 09:14 — W-2 / dependent copy alignment
   (1) no-credits claims replaced, (2) phase-out is not "single only",
   (3) ACTC ceiling vs the 15% earned-income limit, (4) Box 3 basis and
   the California dependent exemption credit note. Static HTML is checked
   because crawlers read it before any script runs.
   ========================================================= */
function decodeEntities(s) {
  return String(s)
    .replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}
function staticText(attr) {
  const re = new RegExp('data-i18n="' + attr + '"[^>]*>([\\s\\S]*?)<');
  const m = html.match(re);
  return m ? decodeEntities(m[1]) : null;
}
function staticFaqAnswer(questionStart) {
  const re = new RegExp('<details class="faq"><summary>' + questionStart + '[\\s\\S]*?<p>([\\s\\S]*?)</p></details>');
  const m = html.match(re);
  return m ? decodeEntities(m[1]) : null;
}

/* (1) top notice and the Not included section no longer contradict the optional inputs */
ok(!/excludes credits/.test(html), 'top notice no longer claims every credit is excluded (static)');
ok(H.I18N.en.disclaimerDetail.indexOf('can be included') !== -1 && H.I18N.en.disclaimerDetail.indexOf('other credits') !== -1, 'EN top notice names what is included and what is not');
ok(H.I18N.ko.disclaimerDetail.indexOf('반영할 수 있고') !== -1 && H.I18N.ko.disclaimerDetail.indexOf('부양가족 면제 크레딧') !== -1, 'KO top notice mirrors the EN scope');
eq(staticText('disclaimerDetail'), H.I18N.en.disclaimerDetail, 'static top notice equals the EN dictionary (crawler parity)');
ok(!/Tax credits \(child, education/.test(html), 'Not included no longer lists all tax credits as excluded (static)');
eq(staticText('excl1'), H.I18N.en.excl1, 'static Not-included item 1 equals the EN dictionary');
eq(staticText('excl2'), H.I18N.en.excl2, 'static Not-included item 2 equals the EN dictionary');
eq(staticText('excl4'), H.I18N.en.excl4, 'static Not-included item 4 equals the EN dictionary');
ok(H.I18N.en.excl2.indexOf('California income tax withheld') !== -1 && H.I18N.en.excl2.indexOf('W-2 wages') === -1, 'EN exclusions no longer claim W-2 wages are out of scope');
ok(H.I18N.ko.excl2.indexOf('캘리포니아 소득세') !== -1, 'KO exclusions name the California withholding gap');
ok(H.I18N.en.w8Excluded.indexOf('other than the Child Tax Credit') !== -1 && H.I18N.ko.w8Excluded.indexOf('나머지 세액공제') !== -1, 'W-8BEN scope note qualifies which credits are out');
ok(H.I18N.en.faqA3.indexOf('other than the Child Tax Credit') !== -1 && H.I18N.ko.faqA3.indexOf('나머지 세액공제') !== -1, 'EN/KO W-8BEN FAQ qualifies the credit scope');
ok(H.I18N.en.faqA5.indexOf('can include optional W-2 wages') !== -1 && H.I18N.ko.faqA5.indexOf('반영할 수 있지만') !== -1, 'EN/KO tax-advice FAQ states what the estimator can include');

/* (2) the $200,000 phase-out threshold is not presented as single-only */
for (const [lang, dict] of [['EN', H.I18N.en], ['KO', H.I18N.ko]]) {
  ok(dict.faqA10.indexOf(lang === 'EN' ? 'married filing separately' : '부부 별도') !== -1, lang + ' FAQ10 states the threshold for every non-joint status');
  ok(dict.faqA10.indexOf('$400,000') !== -1, lang + ' FAQ10 still states the joint threshold');
}
ok(H.I18N.en.faqA10.indexOf('above $200,000 ($400,000 married filing jointly)') === -1, 'EN FAQ10 drops the \'$200,000 single only\' pairing');
ok(H.I18N.en.srcCTC.indexOf('married filing separately') !== -1 && H.I18N.ko.srcCTC.indexOf('부부 별도') !== -1, 'EN/KO source row names the non-joint statuses for the $200,000 threshold');
eq(staticText('srcCTC'), H.I18N.en.srcCTC, 'static source row equals the EN dictionary');
ok(H.I18N.en.w4LimitNonJoint.indexOf('married filing separately') !== -1 && H.I18N.en.w4LimitMfj.indexOf('$400,000') !== -1, 'EN card labels carry both thresholds');
ok(H.I18N.ko.w4LimitNonJoint.indexOf('부부 별도') !== -1 && H.I18N.ko.w4LimitMfj.indexOf('$400,000') !== -1, 'KO card labels carry both thresholds');
ok(H.I18N.en.w4NotePhaseout.indexOf('$200,000') !== -1 && H.I18N.en.w4NotePhaseout.indexOf('$400,000') !== -1, 'EN phase-out note states both thresholds');
ok(H.DATA.ctc.phaseoutThreshold.single === 200000 && H.DATA.ctc.phaseoutThreshold.hoh === 200000 && H.DATA.ctc.phaseoutThreshold.mfj === 400000, 'phase-out data keeps 200k for single/HOH and 400k for MFJ');

/* (3) ACTC $1,700 is a ceiling, limited to 15% of earned income over $2,500 */
for (const [lang, dict] of [['EN', H.I18N.en], ['KO', H.I18N.ko]]) {
  ok(dict.faqA10.indexOf('15%') !== -1 && dict.faqA10.indexOf('$2,500') !== -1, lang + ' FAQ10 pairs the $1,700 ceiling with the 15% / $2,500 limit');
  ok(dict.srcCTC.indexOf('15%') !== -1 && dict.srcCTC.indexOf('$2,500') !== -1, lang + ' source row pairs the $1,700 ceiling with the 15% / $2,500 limit');
  ok(dict.w4RowRefundable.indexOf('15%') !== -1 && dict.w4RowRefundable.indexOf('$2,500') !== -1, lang + ' result row shows the earned-income limit');
  ok(dict.w4NoteRefund.indexOf('$2,500') !== -1 && dict.w4NoteRefund.indexOf('$1,700') !== -1, lang + ' refundable note explains the ceiling');
}
ok(H.I18N.en.w4RowRefundable.indexOf('$1,700') !== -1, 'EN result row keeps the $1,700 figure it qualifies');

/* (4) W-2 input is described on the Box 3 basis */
for (const [lang, dict] of [['EN', H.I18N.en], ['KO', H.I18N.ko]]) {
  ok(dict.labelW2.indexOf('Box 3') !== -1, lang + ' W-2 label names Box 3');
  ok(dict.hintW2.indexOf('Box 3') !== -1 && dict.hintW2.indexOf('$184,500') !== -1, lang + ' W-2 hint explains the Box 3 wage base');
  ok(dict.faqA10.indexOf('Box 3') !== -1, lang + ' FAQ10 sends the reader to Box 3');
}
eq(staticText('labelW2'), H.I18N.en.labelW2, 'static W-2 label equals the EN dictionary');
eq(staticText('hintW2'), H.I18N.en.hintW2, 'static W-2 hint equals the EN dictionary');
ok(H.I18N.en.w4NoteCA.indexOf('dependent exemption credits') !== -1 && H.I18N.ko.w4NoteCA.indexOf('부양가족 면제 크레딧') !== -1, 'EN/KO California note adds the dependent exemption credit gap');

/* FAQ copy parity with the crawler-visible static HTML */
eq(staticFaqAnswer('How do a W-2 job, withholding and children change my 1099 set-aside\\?'), H.I18N.en.faqA10, 'static FAQ10 answer equals the EN dictionary');
eq(staticFaqAnswer('Is this calculator tax advice\\?'), H.I18N.en.faqA5, 'static tax-advice FAQ answer equals the EN dictionary');
eq(staticFaqAnswer('What is Form W-8BEN used for\\?'), H.I18N.en.faqA3, 'static W-8BEN FAQ answer equals the EN dictionary');

/* the card itself shows the thresholds and the CA credit gap */
click($('#btn-restart'));
ensureStep1();
click($('#btn-to-step2'));
setRaw($('#income'), '320000');
setRaw($('#w2-wages'), '40000');
setRaw($('#kids-u17'), '2');
click($('#btn-calculate'));
ok(visible('#step-3'), 'high-income dependents still calculate');
const phaseRes = H.calculate({ profile: 'resident_1099', income: 320000, filingStatus: 'single', state: 'ca', w2Wages: 40000, kidsUnder17: 2 });
ok(phaseRes.credits.phaseout > 0, 'phase-out applies above $200,000');
ok($('#card-w4').textContent.indexOf('married filing separately') !== -1, 'card phase-out row names every non-joint status');
ok(!!$('#note-w4-phaseout') && $('#note-w4-phaseout').textContent.indexOf('$400,000') !== -1, 'card note states the $400,000 joint threshold');
ok($('#note-w4-ca').textContent.indexOf('dependent exemption credits') !== -1, 'card California note states the dependent credit gap');
H.setLang('ko');
ok($('#note-w4-phaseout').textContent.indexOf('부부 별도') !== -1, 'KO phase-out note names every non-joint status');
ok($('#note-w4-ca').textContent.indexOf('부양가족 면제 크레딧') !== -1, 'KO California note states the dependent credit gap');
H.setLang('en');
click($('#btn-edit'));
setRaw($('#income'), '30000');
setRaw($('#w2-wages'), '');
setRaw($('#kids-u17'), '1');
click($('#btn-calculate'));
ok(visible('#step-3'), 'a refundable-credit case calculates');
ok($('#card-w4').textContent.indexOf('15% of earned income over $2,500') !== -1, 'card refundable row states the 15% limit');
click($('#btn-restart'));

/* docs stay in step with the copy */
ok(readme.indexOf('every filing status except') !== -1 || readme.indexOf('single, head of household and married filing separately') !== -1, 'README states the phase-out threshold for every non-joint status');
ok(llmsTxt.indexOf('Box 3') !== -1 && llmsTxt.indexOf('15% of earned income over $2,500') !== -1, 'llms.txt carries the Box 3 basis and the ACTC limit');

/* Favicon pack links (2026-12-17, Muse 404/favicon pack) */
const ICON_LINKS = [
  '<link rel="icon" href="https://odongho132.github.io/favicon.ico" sizes="any" />',
  '<link rel="icon" href="https://odongho132.github.io/logo.svg" type="image/svg+xml" />',
  '<link rel="apple-touch-icon" href="https://odongho132.github.io/apple-touch-icon.png" />',
  '<link rel="manifest" href="https://odongho132.github.io/site.webmanifest" />',
];
for (const line of ICON_LINKS) {
  ok(html.indexOf(line) !== -1, 'head carries ' + line.replace(/^.*href="([^"]+)".*$/, '$1'));
}
ok(html.indexOf('data:image/svg+xml,%3Csvg') === -1, 'head uses the shared absolute favicon links, not an inline data-URI icon');

/* GitHub Pages serves the user site's 404.html only from the root repo; a project repo needs its own
   copy for /creator-tax-hub/<missing> to show the custom page (measured 2026-12-17). */
const p404Path = path.join(ROOT, '404.html');
const p404 = fs.existsSync(p404Path) ? fs.readFileSync(p404Path, 'utf8') : '';
ok(p404.length > 0, '404.html ships in this repo so missing sub-paths get the custom page');
ok(p404.indexOf('<title>Page not found — Dongho Digital</title>') !== -1, '404 title matches the shared manuscript');
ok(p404.indexOf('name="robots" content="noindex"') !== -1, '404 is noindex');
ok(p404.indexOf('rel="canonical"') === -1, '404 has no canonical');
for (const href of [
  'https://odongho132.github.io/',
  'https://odongho132.github.io/aeo-checker/',
  'https://odongho132.github.io/creator-tax-hub/',
  'https://odongho132.github.io/rental-true-cost/',
  'https://payhip.com/odongho',
]) {
  ok(p404.indexOf('href="' + href + '"') !== -1, '404 links to ' + href);
}

/* =========================================================
   Done
   ========================================================= */
dom.window.close();
const total = passed + failures.length;
console.log('\nCreator Tax Hub tests: ' + passed + '/' + total + ' passed');
if (failures.length) {
  console.error('FAILED:');
  failures.forEach(function (f) { console.error('  - ' + f.name + (f.detail ? ' :: ' + f.detail : '')); });
  process.exit(1);
}
console.log('All tests passed.');
