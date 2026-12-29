#!/usr/bin/env node
// i18n coverage check for Busmo (10 languages: en fr ar ha yo ig sw zu af am).
//
// Fails (exit 1) when:
//  - welcome or dashboard dictionaries are missing keys in any language
//  - a core dashboard key is still identical to English (beyond the
//    brand/symbol/same-word allowlist below)
//  - a t('...')/tx('...') source-string literal in a covered file is
//    missing from any of the 9 src/lib/i18n/<lang>.json dictionaries
//  - a dictionary value drops or adds {placeholders} vs its source string
//
// Warns (exit 0) with exact counts for known gaps: legal body copy,
// help-article bodies, non-core dashboard identical values, and a
// hardcoded-JSX-text heuristic per area.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LANGS = ['fr','ha','sw','yo','ig','am','ar','zu','af'];
const CORE_PREFIXES = new Set(['nav','common','topbar','sidebar','home','sale','product','expense','inventory','stockStatus','dashboard','settings','mo','welcome','insights','cashflow']);
// English values that are correct as-is in every language (brand/symbols),
// plus same-word values for fr/af.
const IDENTICAL_OK_ALL = new Set(['₦','—','SKU','{roi} ROI','BusmoPay','E-commerce']);
const IDENTICAL_OK_LANG = {
  fr: new Set(['Capital','Services','Production','Source','Description','Transactions','Stock','Actions','Version','Notes']),
  af: new Set(['Filter','Status']),
};
// Files wired through t()/tx() in the 2026-12-23/24 i18n passes.
const COVERED = [
  'src/app/about/page.tsx',
  'src/app/auth/confirm/page.tsx',
  'src/app/confirm-email/page.tsx',
  'src/app/finish-signin/page.tsx',
  'src/app/forgot/page.tsx',
  'src/app/help/page.tsx',
  'src/app/industries/_components/SolutionsSlideshow.tsx',
  'src/app/industries/_components/SuiteChrome.tsx',
  'src/app/industries/page.tsx',
  'src/app/industries/_components/IndustryModuleView.tsx',
  'src/app/industries/_components/healthcare/HealthcareAppointmentsPage.tsx',
  'src/app/industries/_components/healthcare/HealthcareBillingPage.tsx',
  'src/app/industries/_components/healthcare/HealthcarePatientsPage.tsx',
  'src/app/industries/_components/healthcare/HealthcareStaffPage.tsx',
  'src/app/industries/_components/healthcare/HealthcareVisitsPage.tsx',
  'src/app/industries/_components/hospitality/HospitalitySettingsPages.tsx',
  'src/app/industries/_components/hospitality/HospitalityStaffSection.tsx',
  'src/app/industries/_components/hospitality/HotelPublicSite.tsx',
  'src/app/industries/_components/professional/ProfessionalCoreModules.tsx',
  'src/app/industries/_components/professional/ProfessionalFinanceModules.tsx',
  'src/app/industries/_components/professional/ProfessionalShared.tsx',
  'src/app/industries/_components/BusinessSolution.tsx',
  'src/app/industries/_components/EducationDesk.tsx',
  'src/app/industries/_components/FrontDeskDashboard.tsx',
  'src/app/industries/_components/HealthcareDesk.tsx',
  'src/app/industries/_components/IndustryAuthForm.tsx',
  'src/app/industries/_components/IndustryBottomNav.tsx',
  'src/app/industries/_components/IndustryDashboardClient.tsx',
  'src/app/industries/_components/IndustryMO.tsx',
  'src/app/industries/_components/IndustryPricing.tsx',
  'src/app/industries/_components/IndustryWelcome.tsx',
  'src/app/industries/_components/ProfessionalDesk.tsx',
  'src/app/industries/_components/SolutionBrandingForm.tsx',
  'src/app/industries/_components/StaffDeskShell.tsx',
  'src/app/industries/_components/SuiteInstallAppButton.tsx',
  'src/app/industries/_components/hospitality/FrontDeskShell.tsx',
  'src/app/industries/_components/hospitality/HospitalityModules.tsx',
  'src/app/industries/_design/SolutionsDashboard.tsx',
  'src/app/industries/_design/agriculture/overview.tsx',
  'src/app/industries/_design/agriculture/registry.tsx',
  'src/app/industries/_design/agriculture/workspace.tsx',
  'src/app/industries/_design/ai-drawer.tsx',
  'src/app/industries/_design/education/CreateSheets.tsx',
  'src/app/industries/_design/education/attendance.tsx',
  'src/app/industries/_design/education/classes.tsx',
  'src/app/industries/_design/education/enrollment.tsx',
  'src/app/industries/_design/education/fees.tsx',
  'src/app/industries/_design/education/overview.tsx',
  'src/app/industries/_design/education/payments.tsx',
  'src/app/industries/_design/education/reports.tsx',
  'src/app/industries/_design/education/students.tsx',
  'src/app/industries/_design/education/teachers.tsx',
  'src/app/industries/_design/education/timetable.tsx',
  'src/app/industries/_design/education/workspace.tsx',
  'src/app/industries/_design/healthcare/appointments.tsx',
  'src/app/industries/_design/healthcare/billing.tsx',
  'src/app/industries/_design/healthcare/inventory.tsx',
  'src/app/industries/_design/healthcare/overview.tsx',
  'src/app/industries/_design/healthcare/patients.tsx',
  'src/app/industries/_design/healthcare/payments.tsx',
  'src/app/industries/_design/healthcare/reports.tsx',
  'src/app/industries/_design/healthcare/rooms.tsx',
  'src/app/industries/_design/healthcare/staff.tsx',
  'src/app/industries/_design/healthcare/visits.tsx',
  'src/app/industries/_design/healthcare/workspace.tsx',
  'src/app/industries/_design/hospitality/finance.tsx',
  'src/app/industries/_design/hospitality/frontdesk.tsx',
  'src/app/industries/_design/hospitality/guests.tsx',
  'src/app/industries/_design/hospitality/operations.tsx',
  'src/app/industries/_design/hospitality/overview.tsx',
  'src/app/industries/_design/hospitality/reservations.tsx',
  'src/app/industries/_design/hospitality/rooms.tsx',
  'src/app/industries/_design/hospitality/workspace.tsx',
  'src/app/industries/_design/primitives.tsx',
  'src/app/industries/_design/professional/calendar.tsx',
  'src/app/industries/_design/professional/clients.tsx',
  'src/app/industries/_design/professional/expenses.tsx',
  'src/app/industries/_design/professional/invoices.tsx',
  'src/app/industries/_design/professional/overview.tsx',
  'src/app/industries/_design/professional/projects.tsx',
  'src/app/industries/_design/professional/reports.tsx',
  'src/app/industries/_design/professional/tasks.tsx',
  'src/app/industries/_design/professional/team.tsx',
  'src/app/industries/_design/professional/time.tsx',
  'src/app/industries/_design/professional/workspace.tsx',
  'src/app/industries/_design/shell.tsx',
  'src/app/industries/business/page.tsx',
  'src/app/login/form/page.tsx',
  'src/app/login/page.tsx',
  'src/app/login/staff/page.tsx',
  'src/app/owner/dashboard/Addexpensepage.tsx',
  'src/app/owner/dashboard/Addproductpage.tsx',
  'src/app/owner/dashboard/AppShell.tsx',
  'src/app/owner/dashboard/CashReconciliationPage.tsx',
  'src/app/owner/dashboard/CreditTrackingPage.tsx',
  'src/app/owner/dashboard/CustomersPage.tsx',
  'src/app/owner/dashboard/DeadStockInsights.tsx',
  'src/app/owner/dashboard/HomePage.tsx',
  'src/app/owner/dashboard/InlineAIChat.tsx',
  'src/app/owner/dashboard/InventoryOverviewCards.tsx',
  'src/app/owner/dashboard/InventoryPage.tsx',
  'src/app/owner/dashboard/InventoryTable.tsx',
  'src/app/owner/dashboard/LangContext.tsx',
  'src/app/owner/dashboard/LowStockPanel.tsx',
  'src/app/owner/dashboard/MobileAskMOPage.tsx',
  'src/app/owner/dashboard/live-talk/LiveTalkMO.tsx',
  'src/app/owner/dashboard/MoSalesPage.tsx',
  'src/app/owner/dashboard/MoneyControlPage.tsx',
  'src/app/owner/dashboard/MoniepointDailyCheck.tsx',
  'src/app/owner/dashboard/MoniepointSalePanel.tsx',
  'src/app/owner/dashboard/MoniepointSettings.tsx',
  'src/app/owner/dashboard/NotificationsPanel.tsx',
  'src/app/owner/dashboard/PayrollPage.tsx',
  'src/app/owner/dashboard/PricingModal.tsx',
  'src/app/owner/dashboard/ReceiptGenerator.tsx',
  'src/app/owner/dashboard/RecordSalePage.tsx',
  'src/app/owner/dashboard/ReportsPage.tsx',
  'src/app/owner/dashboard/SettingsPage.tsx',
  'src/app/owner/dashboard/StaffPage.tsx',
  'src/app/owner/dashboard/Sidebar.tsx',
  'src/app/owner/dashboard/Topbar.tsx',
  'src/app/owner/dashboard/SuppliersPage.tsx',
  'src/app/owner/dashboard/TrialBanner.tsx',
  'src/app/pricing/page.tsx',
  'src/app/privacy/page.tsx',
  'src/app/reset-password/page.tsx',
  'src/app/signup/staff/page.tsx',
  'src/app/staff/home/page.tsx',
  'src/app/staff/home/StaffDashboard.tsx',
  'src/app/staff/home/CompactStaffHome.tsx',
  'src/app/staff/home/HomePage.tsx',
  'src/app/staff/home/OtherPages.tsx',
  'src/app/staff/home/pages/SalePage.tsx',
  'src/app/staff/home/components/ProductCard.tsx',
  'src/app/staff/home/pages/TerminalModePage.tsx',
  'src/components/app/NetworkStatus.tsx',
  'src/app/staff/home/pages/ExtraFeaturePages.tsx',
  'src/app/staff/home/pages/MaterialCollectionPage.tsx',
  'src/app/staff/home/components/Sidebar.tsx',
  'src/app/staff/home/components/TerminalBottomNav.tsx',
  'src/app/staff/home/components/Topbar.tsx',
  'src/app/staff/home/components/shared.tsx',
  'src/app/staff/forgot/page.tsx',
  'src/app/staff/home/components/SmartCounter.tsx',
  'src/app/staff/login/page.tsx',
  'src/app/staff/set-password/page.tsx',
  'src/app/subscribe/page.tsx',
  'src/app/subscribe/success/page.tsx',
  'src/app/terms/page.tsx',
  'src/app/verify/page.tsx',
  'src/app/welcome/components/AnnouncementBar.tsx',
  'src/app/welcome/components/AskMOSupportAgent.tsx',
  'src/app/welcome/components/Footer.tsx',
  'src/app/welcome/components/Navbar.tsx',
  'src/app/welcome/components/SiteChrome.tsx',
  'src/app/welcome/components/SupportSection.tsx',
  'src/app/welcome/download/page.tsx',
  'src/app/welcome/help/page.tsx',
  'src/app/welcome/signup/SuccessScreen.tsx',
  'src/app/welcome/signup/onboarding-steps.tsx',
  'src/app/welcome/signup/onboarding-ui.tsx',
  'src/app/welcome/signup/page.tsx',
  'src/app/welcome/support/page.tsx',
  'src/components/BranchSwitcher.tsx'
];
// Legal body copy (privacy/terms) is translated as of 2026-12-24 and is
// checked like every other covered file.

let failures = 0;
const fail = (msg) => { failures++; console.log('FAIL', msg); };
const warn = (msg) => console.log('warn', msg);
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const unescape = (s) => s.replace(/\\'/g, '\u0000').replace(/\\"/g, '\u0001').replace(/\\\\/g, '\\').replace(/\u0000/g, "'").replace(/\u0001/g, '"').replace(/\\n/g, '\n');

// Parse `const <lang>... = { 'key': 'value', ... }` blocks from a dict file.
function parseDictFile(path, endMarker) {
  const src = read(path);
  const starts = [];
  for (const m of src.matchAll(/const (\w+)(?:: \w+)? = \{/g)) starts.push([m[1], m.index + m[0].length]);
  const out = {};
  starts.forEach(([lang, start], i) => {
    const end = i + 1 < starts.length ? src.lastIndexOf('const ', starts[i + 1][1]) : src.indexOf(endMarker);
    const seg = src.slice(start, end === -1 ? undefined : end);
    const dict = {};
    for (const m of seg.matchAll(/'([\w.]+)'\s*:\s*'((?:\\.|[^'\\])*)'/g)) dict[m[1]] = unescape(m[2]);
    for (const m of seg.matchAll(/'([\w.]+)'\s*:\s*"((?:\\.|[^"\\])*)"/g)) dict[m[1]] = unescape(m[2]);
    out[lang] = dict;
  });
  return out;
}

// 1. Welcome + dashboard key parity and identical-to-English counts.
for (const [label, path, marker] of [
  ['welcome', 'src/app/welcome/translations.ts', 'export const WELCOME_TRANSLATIONS'],
  ['dashboard', 'src/app/owner/dashboard/translations.ts', 'export const TRANSLATIONS'],
]) {
  const dicts = parseDictFile(path, marker);
  const en = dicts.en || {};
  console.log(`${label}: en ${Object.keys(en).length} keys`);
  for (const lang of LANGS) {
    const d = dicts[lang] || {};
    const missing = Object.keys(en).filter((k) => !(k in d));
    if (missing.length) fail(`${label}/${lang} missing ${missing.length} keys: ${missing.slice(0, 8).join(', ')}`);
    const ident = Object.keys(en).filter((k) => d[k] === en[k]);
    console.log(`  ${lang}: ${Object.keys(d).length} keys, identical-to-en ${ident.length}`);
    if (label === 'dashboard') {
      const badCore = ident.filter((k) => CORE_PREFIXES.has(k.split('.')[0])
        && !IDENTICAL_OK_ALL.has(en[k]) && !(IDENTICAL_OK_LANG[lang]?.has(en[k])));
      if (badCore.length) fail(`dashboard/${lang} core keys still English: ${badCore.join(', ')}`);
      const byPrefix = {};
      for (const k of ident) byPrefix[k.split('.')[0]] = (byPrefix[k.split('.')[0]] || 0) + 1;
      warn(`dashboard/${lang} identical by prefix: ${JSON.stringify(byPrefix)}`);
    }
  }
}

// 2. Source-string dictionaries: placeholder integrity.
const jsonDicts = {};
for (const lang of LANGS) {
  jsonDicts[lang] = JSON.parse(read(`src/lib/i18n/${lang}.json`));
  const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  let bad = 0;
  for (const [k, v] of Object.entries(jsonDicts[lang])) if (ph(k) !== ph(v)) bad++;
  console.log(`lib/i18n/${lang}.json: ${Object.keys(jsonDicts[lang]).length} entries`);
  if (bad) fail(`lib/i18n/${lang}.json has ${bad} placeholder mismatches`);
}

// 3. Covered-file t()/tx() literals must exist in all 9 dictionaries.
const litRe = /\b(?:t|tx)\(\s*'((?:\\.|[^'\\])*)'|\b(?:t|tx)\(\s*"((?:\\.|[^"\\])*)"/g;
for (const file of COVERED) {
  if (!existsSync(join(ROOT, file))) { fail(`covered file missing: ${file}`); continue; }
  const src = read(file);
  const seen = new Set();
  for (const m of src.matchAll(litRe)) {
    const lit = unescape(m[1] ?? m[2]);
    if (seen.has(lit)) continue;
    seen.add(lit);
    if (/^[\w]+(\.[\w]+)+$/.test(lit)) continue;      // dashboard dict key
    if (!/[A-Za-z]/.test(lit)) continue;               // symbols/amounts
    const missingIn = LANGS.filter((l) => !(lit in jsonDicts[l]));
    if (missingIn.length) {
      fail(`${file}: literal missing in ${missingIn.join(',')}: ${JSON.stringify(lit.slice(0, 80))}`);
    }
  }
}

// 4. Help-article bodies: every article content string (concatenated
// literals in the data file) must exist in all 9 dictionaries, since the
// help page renders t(article.content).
try {
  const help = read('src/app/welcome/help/helpArticles.ts');
  let bodies = 0;
  for (const m of help.matchAll(/content:\s*\n?((?:\s*'(?:\\.|[^'\\])*'\s*\+?)+)/g)) {
    const body = [...m[1].matchAll(/'((?:\\.|[^'\\])*)'/g)].map((x) => unescape(x[1])).join('');
    if (!body) continue;
    bodies++;
    const missingIn = LANGS.filter((l) => !(body in jsonDicts[l]));
    if (missingIn.length) fail(`help article body missing in ${missingIn.join(',')}: ${JSON.stringify(body.slice(0, 80))}`);
  }
  console.log(`welcome help article bodies checked: ${bodies}`);
} catch { /* file moved; not a failure */ }

// 5. Hardcoded JSX text heuristic per area (report only).
function walk(dir, acc = []) {
  for (const name of readdirSync(join(ROOT, dir))) {
    const p = join(dir, name);
    if (statSync(join(ROOT, p)).isDirectory()) walk(p, acc);
    else if (p.endsWith('.tsx')) acc.push(p);
  }
  return acc;
}
function hardcodedCount(files) {
  let n = 0;
  for (const f of files) {
    const src = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    for (const m of src.matchAll(/>([^<>{}]+)</g)) {
      const t = m[1].trim();
      if (/[A-Za-z]{2,}/.test(t) && !/^[\d\s.,:%+\-–—/()₦$]+$/.test(t)) n++;
    }
    for (const m of src.matchAll(/\b(?:placeholder|title|aria-label|alt|label)="([^"]*[A-Za-z]{2,}[^"]*)"/g)) n++;
  }
  return n;
}
for (const [area, dir] of [
  ['dashboard', 'src/app/owner/dashboard'],
  ['industries', 'src/app/industries'],
  ['welcome', 'src/app/welcome'],
  ['components', 'src/components'],
]) {
  try { warn(`hardcoded JSX heuristic ${area}: ${hardcodedCount(walk(dir))}`); } catch {}
}

console.log(failures ? `\n${failures} failure(s)` : '\nall i18n checks passed');
process.exit(failures ? 1 : 0);
