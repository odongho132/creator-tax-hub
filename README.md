# 🧮 Creator Tax Hub — 1099 Tax Set-Aside Calculator 2026 (EN/KO)

Static, single-file, browser-only estimator for US freelancers, California LLC owners, and international creators. No build step, no external dependencies except the Umami analytics script.

- **Live**: https://odongho132.github.io/creator-tax-hub/
- **Source**: this folder (`index.html` contains HTML + CSS + JS + EN/KO dictionary)
- **Repo**: `odongho132/creator-tax-hub` (GitHub Pages, `main` / root)
- **Tax year**: 2026 · **Last verified**: 2026-12-16 · **Data version**: 2026.2

> **Educational estimator only — not tax, legal, or CPA advice; no tax savings guaranteed.**
> Not affiliated with the IRS or the California Franchise Tax Board.

## What it does

1. **Three profiles**
   - **US Resident — 1099 / Sole proprietor**: Schedule C / Schedule SE / Form 1040-ES estimate, federal + state.
   - **California LLC (single-member, disregarded)**: same federal estimate, plus the $800 California LLC annual tax reminder and the $250,000+ LLC fee tiers.
   - **Non-US / International creator**: Form W-8BEN boundary (who signs, give it to the payer — not the IRS, 30% withholding risk if missing) and an explicit list of what is **not** calculated (treaty rates, 1040-NR, S-Corp optimization, credits).
2. **2026 estimator inputs**: annual net self-employment income, filing status (Single / Married filing jointly / Head of household), state (California / No state tax / Other rough rate), plus a collapsed **optional W-4-style block** under the income step — W-2 annual wages, federal income tax already withheld (W-2 box 2), children under 17, and other dependents. All four default to blank/0, so leaving the block closed reproduces the original estimate exactly.
3. **Outputs**
   - Self-employment tax breakdown: net earnings = 92.35% of net profit; Social Security 12.4% up to $184,500 of net earnings; Medicare 2.9% uncapped; deductible half.
   - **W-2 + 1099 combined**: W-2 wages share the $184,500 Social Security wage base with 1099 earnings (only `max(0, 184,500 − W-2 wages)` is taxed at 12.4% on net earnings), are added to the federal AGI and taxable income, and are added to the California taxable income. Federal withholding and the dependents credits reduce the federal amount still due; a dedicated results card shows each step.
   - Federal income tax: 2026 brackets + standard deduction after the deductible half of SE tax.
   - California income tax: 2026 FTB brackets + standard deduction (simplified; CA disallows the half-SE-tax deduction).
   - California LLC $800 annual tax (due April 15) and LLC fee tier.
   - Quarterly set-aside: federal Form 1040-ES in four equal 25% installments — **Apr 15, Jun 15, Sep 15, 2026 and Jan 15, 2027 (2026 Q4)** — with next/past status. When state is California, the schedule splits **Federal 25% / 25% / 25% / 25%** and **California FTB 540-ES 30% / 40% / 0% / 30%** per quarter (Apr 15 · Jun 15 · Sep 15 · Jan 15) and highlights the June 40% / September 0% trap.
4. **Prominent YMYL disclaimer** at the top, in the results, and in the footer.
5. **Privacy**: every calculation runs in the browser. No input is uploaded or sent. Umami counts anonymous, cookieless page views and button clicks only.
6. **SEO/AEO**: `WebApplication` + `FAQPage` JSON-LD (matching visible EN FAQ copy), `robots.txt` (allows AI crawlers + Bingbot), `sitemap.xml` (hreflang en/ko), `llms.txt`, OG/Twitter meta.
7. **Bundle CTA (live)**: the 2026 Freelancer Tax Set-Aside Pack — Federal + California (EN/KO) is $39 regular / $29 launch price on Gumroad (`https://odongho.gumroad.com/l/tax-set-aside-pack`) and Payhip (`https://payhip.com/b/ycCfN`). The ZIP (13 files) contains the offline calculator, README PDF, W-9/W-8BEN checklist (EN/KO), quarterly payment calendar + 3 worked examples (EN/KO), Schedule C expense tracker XLSX, invoice template DOCX/PDF (EN/KO), and the California pre-LLC checklist (EN/KO). Build script: `bundle/build_bundle.py` (bundle artifacts stay local and are not published on GitHub Pages).
8. **SEO/AEO**: `hreflang` alternates in head, statically pre-rendered EN FAQ inside `#faq-list` (10 items) while the KO toggle re-renders, `og:image` / `twitter:image` → `og.png` (1200×630), and a “Last verified: 2026-12-16 (IRS Rev. Proc. 2025-32 · FTB Oct 2026 Indexing)” meta line near the top.
9. **California standard deduction basis note**: the estimator uses the FTB's announced 2026 indexed standard deduction ($5,900 single / $11,800 joint or HOH; FTB Tax News, October 2026 — 2026 Indexing) with the 2026 California Tax Rate Schedules. The currently posted 2026 Form 540-ES instructions worksheet still prints the 2025 amounts ($5,706 / $11,412) and the 2025 tax table while saying complete 2026 amounts will be posted in late December 2026; the basis note tells visitors to confirm against the final FTB 2026 forms.

## 2026 data and official sources

All figures live in the `DATA` object at the top of the script in `index.html`. Each block carries its official source URL; the page's **Assumptions** section lists them.

| Item | 2026 value | Source |
| --- | --- | --- |
| SE net earnings factor | 92.35% of net profit | https://www.irs.gov/businesses/small-businesses-self-employed/self-employment-tax-social-security-and-medicare-taxes |
| SE tax rate | 15.3% = 12.4% Social Security + 2.9% Medicare | same as above |
| Social Security wage base | $184,500 (Medicare uncapped) | https://www.ssa.gov/faqs/en/questions/KA-02387.html |
| Schedule SE threshold | Net earnings under $400 → not required | https://www.irs.gov/businesses/small-businesses-self-employed/self-employment-tax-social-security-and-medicare-taxes |
| Federal standard deduction | $16,100 single · $32,200 MFJ · $24,150 HOH | https://www.irs.gov/pub/irs-drop/rp-25-32.pdf |
| Federal brackets | 10–37%, thresholds in `DATA.federal.brackets` | https://www.irs.gov/pub/irs-drop/rp-25-32.pdf |
| California standard deduction | $5,900 single · $11,800 joint/HOH (2026 indexing; the currently posted 2026 Form 540-ES worksheet still prints the 2025 $5,706 / $11,412 amounts — see the page's basis note) | https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html |
| California brackets | 1–12.3%, thresholds in `DATA.california.brackets` | https://www.ftb.ca.gov/forms/2026/2026-540-tax-rate-schedules.pdf |
| California LLC annual tax | $800, due April 15 (calendar-year LLCs; first year: 15th day of the 4th month after SOS registration; FTB 3522) | https://www.ftb.ca.gov/forms/2026/2026-3522.pdf |
| California LLC fee | $900 at $250,000–$499,999; $2,500 at $500,000–$999,999; $6,000 at $1M–$4,999,999; $11,790 at $5M+; estimated fee due 15th day of the 6th month (June 15) via FTB 3536 | https://www.ftb.ca.gov/file/business/types/limited-liability-company/index.html |
| Form 1040-ES due dates | Apr 15, Jun 15, Sep 15, 2026; Jan 15, 2027 · four equal 25% installments | https://www.irs.gov/pub/irs-pdf/f1040es.pdf |
| Child Tax Credit (2026) | $2,200 per child under 17; phase-out $50 per $1,000 of MAGI over $200,000 for single, head of household and married filing separately, or $400,000 married filing jointly; non-refundable part limited to federal tax | https://www.irs.gov/credits-deductions/individuals/child-tax-credit-and-credit-for-other-dependents |
| Additional Child Tax Credit (refundable) | Up to $1,700 per child; 15% of earned income over $2,500 — shown for reference only, not subtracted from the set-aside | https://www.irs.gov/credits-deductions/individuals/child-tax-credit-and-credit-for-other-dependents · https://www.irs.gov/pub/irs-prior/f1040s8--2026.pdf |
| Credit for Other Dependents | $500 per dependent, same phase-out ($200,000 for every status except MFJ, $400,000 MFJ), not refundable | https://www.irs.gov/credits-deductions/individuals/child-tax-credit-and-credit-for-other-dependents |
| W-2 wages vs the wage base | W-2 wages and self-employment earnings share the one $184,500 OASDI base for 2026; the input is entered on the Box 3 (Social Security wages) basis, with Box 1 or annual salary as the fallback | https://www.ssa.gov/news/en/cola/factsheets/2026.html |
| California FTB 540-ES installments | 30% Apr 15 · 40% Jun 15 · 0% Sep 15 · 30% Jan 15 (same four dates as federal); $500 threshold | https://www.ftb.ca.gov/forms/2026/2026-540-es-instructions.html · https://www.ftb.ca.gov/pay/estimated-tax-payments.html |
| Estimated tax safe harbor | Owe ≥ $1,000 → generally required; 90% of current year or 100% of prior year (110% if prior AGI > $150,000) | https://www.irs.gov/publications/p505 |
| Form W-8BEN boundary | Foreign individual → withholding agent/payer, before payment; not sent to IRS; U.S. persons use W-9; entities W-8BEN-E; missing form → possible 30% withholding | https://www.irs.gov/forms-pubs/about-form-w-8-ben · https://www.irs.gov/instructions/iw8ben |
| CA half-SE-tax deduction | Not allowed in California | https://www.ftb.ca.gov/file/personal/filing-situations/employee-or-independent-contractor.html |

### Maintenance rule (tax-law changes)

When any rate, cap, threshold, due date, or form rule changes:

1. Update the matching value in `DATA` inside `index.html` and bump `DATA.version` and `DATA.lastVerified`.
2. Update the **Assumptions**, **Sources** table, `llms.txt`, and this README with the new official source URL and verification date.
3. Update the visible FAQ copy **and** the FAQPage JSON-LD in `index.html` together (they must match).
4. Re-run `node tests/run-tests.mjs` until 100% pass, then push to `main` and check the live page.

## Analytics (Umami)

- Script: `https://cloud.umami.is/script.js`, `data-website-id="b131a034-1f89-485a-8b94-d16869fa382c"` (existing Umami Cloud Hobby site).
- Custom events:
  - `tax_calc_started { profile }` — profile is `resident_1099` | `ca_llc` | `international`.
  - `tax_calc_completed { profile, tier, w4? }` — `tier` is a coarse income band: `0`, `under-25k`, `25k-50k`, `50k-100k`, `100k-200k`, `200k-plus`, or `na` (international). `w4: 'yes'` is added only when the optional W-2/dependents block was used — never the wage, withholding or dependent counts.
  - `bundle_cta_click { location }` — `primary` | `payhip`.
- **Never sent**: income amount, filing status, state, or any personal information. The payload is constructed from the allow-listed fields above only.

## Tests

```bash
# from this folder
/workspace/.tools/node/bin/node tests/run-tests.mjs
```

The suite loads the shipped `index.html` in jsdom and verifies: the tax engine math and edge cases (SS cap $184,500, $400 SE threshold, 2026 brackets, CA brackets, CA $800 LLC, LLC fee tiers, $250,000 boundary), the optional W-4-style inputs (W-2 wages sharing the $184,500 wage base, combined federal/CA taxable income, withholding subtracted from the federal balance with a $0 floor, Child Tax Credit $2,200 / Credit for Other Dependents $500 with the $200,000 / $400,000 phase-out, refundable ACTC cap, all-zero defaults reproducing the base estimate, EN/KO rendering of the new card, validation, and restart), quarterly dates including 2026 Q4 Jan 15, 2027, the California FTB 540-ES 30% / 40% / 0% / 30% installment split (Sep 15 CA = $0, Jun 15 CA = 40%, sum = 100%, per-quarter federal + CA totals) and its EN/KO rendering (including the June 40% / Sep 0% trap note), W-8BEN boundary and excluded-scope copy, disclaimers, JSON-LD validity (`WebApplication` + `FAQPage` and FAQ parity with visible copy), `robots.txt`/`sitemap.xml`/`llms.txt`, Umami script and no-PII event payloads, EN/KO dictionary parity and language switching, theme toggle, multi-step UI flow, input validation, privacy (no network calls), and CTA placeholder links.
