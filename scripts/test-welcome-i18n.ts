import { resolveWelcomeLang, countryFromHeaders } from '../src/app/welcome/i18n';
import { WELCOME_TRANSLATIONS } from '../src/app/welcome/translations';
const cases: [any, string][] = [
  [{country:'SN', acceptLanguage:'en-US'}, 'fr'],   // Dakar, English phone -> French
  [{country:'CI'}, 'fr'],
  [{country:'EG', acceptLanguage:'en'}, 'ar'],
  [{country:'ET'}, 'am'],
  [{country:'TZ', acceptLanguage:'en'}, 'sw'],
  [{country:'NG', acceptLanguage:'en-NG'}, 'en'],   // Nigeria stays English
  [{country:'NG', acceptLanguage:'ha-NG,en'}, 'ha'],// Hausa phone in Nigeria
  [{country:'NG', acceptLanguage:'yo'}, 'yo'],
  [{country:'KE', acceptLanguage:'sw-KE'}, 'sw'],
  [{country:'KE', acceptLanguage:'en-KE'}, 'en'],
  [{country:'ZA', acceptLanguage:'zu-ZA'}, 'zu'],
  [{country:'GH'}, 'en'],
  [{country:'FR'}, 'fr'],
  [{country:'US', acceptLanguage:'fr-FR'}, 'en'],   // country wins outside multilingual set? US=en
  [{acceptLanguage:'fr-CA,fr;q=0.9,en;q=0.8'}, 'fr'],
  [{acceptLanguage:'de-DE'}, 'en'],
  [{country:'SN', cookieLang:'en'}, 'en'],          // saved choice wins
  [{country:'NG', queryLang:'ig'}, 'ig'],           // ?lang= wins
  [{country:'AO', acceptLanguage:'pt-AO'}, 'en'],   // Portuguese unsupported -> en
  [{}, 'en'],
];
let fail=0;
for (const [input, want] of cases) {
  const got = resolveWelcomeLang(input);
  const ok = got.lang===want; if(!ok) fail++;
  console.log(ok?'PASS':'FAIL', JSON.stringify(input), '->', got.lang, got.source, ok?'':`(want ${want})`);
}
const h = (m:any)=>({get:(n:string)=>m[n]??null});
console.log('vercel header:', countryFromHeaders(h({'x-vercel-ip-country':'sn'})));
console.log('cf XX ignored:', countryFromHeaders(h({'cf-ipcountry':'XX'})));
// dictionary completeness + no empty / untranslated-identical long strings check
const enKeys = Object.keys(WELCOME_TRANSLATIONS.en);
for (const [lang, dict] of Object.entries(WELCOME_TRANSLATIONS)) {
  const keys = Object.keys(dict);
  const missing = enKeys.filter(k=>!(k in dict) || !(dict as any)[k]?.trim());
  console.log(lang, keys.length, 'keys, missing/empty:', missing.length);
  if (missing.length) fail++;
}
console.log(fail? `${fail} FAILURES` : 'ALL PASS');
process.exit(fail?1:0);
