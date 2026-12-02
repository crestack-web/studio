/** Brand kit: details the crew reuses in posts, documents and invoices. */

export type BrandKit = {
  name?: string;
  tagline?: string;
  colors?: string;
  tone?: string;
  phone?: string;
  email?: string;
  address?: string;
  website?: string;
  social?: string;
  payment?: string;
  logoUrl?: string;
};

export const BRAND_FIELDS: Array<{ key: Exclude<keyof BrandKit, 'logoUrl'>; label: string; placeholder: string; long?: boolean }> = [
  { key: 'name', label: 'Business name', placeholder: 'Mama Ada Kitchen' },
  { key: 'tagline', label: 'Tagline', placeholder: 'Home-cooked meals, delivered hot' },
  { key: 'colors', label: 'Brand colours', placeholder: 'Teal and warm yellow' },
  { key: 'tone', label: 'Tone of voice', placeholder: 'Warm, playful, a little Lagos slang' },
  { key: 'phone', label: 'Phone / WhatsApp', placeholder: '+234 803 000 0000' },
  { key: 'email', label: 'Email', placeholder: 'hello@yourshop.com' },
  { key: 'address', label: 'Address', placeholder: '12 Admiralty Way, Lekki, Lagos' },
  { key: 'website', label: 'Website', placeholder: 'yourshop.com' },
  { key: 'social', label: 'Social handles', placeholder: '@mamaadakitchen on Instagram and TikTok' },
  { key: 'payment', label: 'Payment details for invoices', placeholder: 'Bank, account name, account number', long: true },
];

export function cleanBrand(input: any): BrandKit {
  const out: BrandKit = {};
  for (const f of BRAND_FIELDS) {
    const v = String(input?.[f.key] ?? '').replace(/[\u0000-\u001f]+/g, f.long ? '\n' : ' ').trim();
    if (v) (out as any)[f.key] = v.slice(0, f.long ? 400 : 160);
  }
  const logo = String(input?.logoUrl || '').trim();
  if (/^https:\/\/[^\s"'<>]+$/i.test(logo)) out.logoUrl = logo.slice(0, 500);
  return out;
}

export function brandToText(b: BrandKit): string {
  const lines: string[] = [];
  for (const f of BRAND_FIELDS) {
    const v = b[f.key];
    if (v) lines.push(`- ${f.label}: ${String(v).replace(/\n/g, '; ')}`);
  }
  if (b.logoUrl) lines.push('- Logo: saved');
  return lines.join('\n');
}
