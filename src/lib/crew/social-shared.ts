/** Social post image formats and art direction (shared, testable). */

export type SocialFormat = { id: string; label: string; width: number; height: number; ratio: string; layout: string };

export const SOCIAL_FORMATS: SocialFormat[] = [
  { id: 'instagram_post', label: 'Instagram post', width: 1080, height: 1080, ratio: '1:1 square', layout: 'Centered subject with breathing room on all sides.' },
  { id: 'instagram_portrait', label: 'Instagram portrait', width: 1080, height: 1350, ratio: '4:5 portrait', layout: 'Subject in the middle third; keep the top fifth calm for a headline.' },
  { id: 'instagram_story', label: 'Instagram / Facebook story', width: 1080, height: 1920, ratio: '9:16 vertical', layout: 'Keep the top 14% and bottom 18% free of important details (app buttons cover them); subject in the center.' },
  { id: 'whatsapp_status', label: 'WhatsApp status', width: 1080, height: 1920, ratio: '9:16 vertical', layout: 'Bold, simple composition readable on a small screen; keep the top and bottom edges clear.' },
  { id: 'facebook_post', label: 'Facebook post', width: 1200, height: 1500, ratio: '4:5 portrait', layout: 'Clear focal point, headline space at the top.' },
  { id: 'x_post', label: 'X (Twitter) post', width: 1600, height: 900, ratio: '16:9 landscape', layout: 'Subject left or right of center with negative space on the other side for a headline.' },
  { id: 'linkedin_post', label: 'LinkedIn post', width: 1200, height: 1200, ratio: '1:1 square', layout: 'Clean, professional, uncluttered.' },
  { id: 'tiktok_cover', label: 'TikTok / Reels cover', width: 1080, height: 1920, ratio: '9:16 vertical', layout: 'Big central subject; headline area in the upper middle; bottom quarter clear.' },
  { id: 'flyer', label: 'Flyer (A4 portrait)', width: 1240, height: 1754, ratio: 'A4 portrait', layout: 'Poster layout: headline zone at the top, hero image in the middle, clean band at the bottom for details.' },
  { id: 'youtube_thumbnail', label: 'YouTube thumbnail', width: 1280, height: 720, ratio: '16:9 landscape', layout: 'One big subject, high contrast, headline space on one side.' },
];

export function socialFormat(id: string): SocialFormat {
  return SOCIAL_FORMATS.find((f) => f.id === id) || SOCIAL_FORMATS[0];
}

const STYLES: Record<string, string> = {
  photo: 'Photorealistic commercial product photography, professional studio or lifestyle lighting, shallow depth of field, crisp detail.',
  lifestyle: 'Authentic lifestyle photography, natural light, real-life setting, candid and warm.',
  bold: 'Bold graphic design, strong colour blocks, high contrast, modern and eye-catching.',
  minimal: 'Minimal and clean, lots of negative space, soft neutral background, premium feel.',
  luxury: 'Luxury aesthetic, rich dark tones with gold accents, elegant lighting, high-end feel.',
  playful: 'Playful and vibrant, bright cheerful colours, fun shapes, energetic.',
  illustration: 'Flat vector illustration, clean shapes, friendly modern style.',
  '3d': 'Glossy 3D render, soft studio lighting, smooth materials, vibrant.',
};

export type SocialPostInput = {
  platform?: string;
  subject?: string;
  goal?: string;
  headline?: string;
  offer?: string;
  style?: string;
  colors?: string;
  mood?: string;
};

export function cleanHeadline(text: string): string {
  return String(text || '')
    .replace(/["\u201c\u201d]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 7)
    .join(' ')
    .slice(0, 48);
}

/** Art-direction prompt for the image model. */
export function buildSocialPrompt(input: SocialPostInput, businessName: string): string {
  const f = socialFormat(String(input.platform || ''));
  const style = STYLES[String(input.style || '').toLowerCase()] || STYLES.photo;
  const headline = cleanHeadline(input.headline || '');
  const parts = [
    `Social media ${f.label} image, ${f.ratio} composition.`,
    `Feature: ${String(input.subject || 'the product').slice(0, 400)}.`,
    input.goal ? `Purpose: ${String(input.goal).slice(0, 120)}.` : '',
    input.offer ? `It promotes this offer: ${String(input.offer).slice(0, 160)}.` : '',
    `Style: ${style}`,
    input.mood ? `Mood: ${String(input.mood).slice(0, 80)}.` : '',
    input.colors ? `Brand colours: ${String(input.colors).slice(0, 80)}; use them as the dominant palette.` : '',
    `Layout: ${f.layout}`,
    'If people or places appear, reflect a modern Nigerian / West African setting unless the subject says otherwise.',
    headline
      ? `Include exactly this text once, large, in a bold clean sans-serif, perfectly spelled, high contrast and easy to read: "${headline}". No other words, letters, numbers, logos or watermarks.`
      : 'Do not include any text, letters, numbers, logos or watermarks.',
    `Made for ${String(businessName || 'a small business').slice(0, 80)}. High quality, sharp, well composed, scroll-stopping.`,
  ];
  return parts.filter(Boolean).join(' ');
}
