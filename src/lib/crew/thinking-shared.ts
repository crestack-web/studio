/**
 * Task-aware "crew at work" steps. Built from what the owner asked (and what
 * they attached) so the loading line describes the actual job, not a fixed
 * script. Each step has its own duration; the last one holds until the reply.
 */

export type ThinkStep = { text: string; ms: number };
export type ThinkInput = { question: string; photos?: number; files?: string[]; room: string; nameFor?: (id: string) => string };

const AGENT_HINTS: Array<[string, RegExp]> = [
  ['dial', /\b(call script|phone call|cold call|call (my|the|a|this) (customer|client|supplier)|call notes|before (i|we) call|after the call)\b/],
  ['brew', /\b(morning (brief|briefing|round-?up|update)|daily (brief|briefing|round-?up|digest)|end of (the )?day (wrap|summary)|start my day)\b/],
  ['snap', /\b(product (photo|photos|picture|pictures|shots?)|photo ?shoot|shot list|product descriptions?|catalog(ue)?)\b/],
  ['boost', /\b(campaign|campaigns|ads|ad budget|run an ad|boost (a |my )?post|launch|giveaway|promo budget)\b/],
  ['tote', /\b(online (store|shop|orders?)|my store|webstore|e-?commerce|mo-?sell|bumpa|shopify|listings?|pending orders|new orders)\b/],
  ['sum', /\b(cost price|selling price|how much should (i|we) (charge|sell)|what (should|do) (i|we) charge|markup|mark-up|break ?even|vat)\b/],
  ['fern', /\b(loyal|loyalty|repeat customers?|regulars|rewards? (card|scheme|program|programme)|referrals?|reviews?|keep customers)\b/],
  ['stash', /\b(set aside|put aside|tax (pot|money|savings)|save for (tax|rent)|business savings|emergency fund|savings (target|goal) for)\b/],
  ['brief', /\b(invoice|quote|quotation|receipt|proposal|letter|report|policy|contract|cv|resume|document|pdf|price ?list|spreadsheet)\b/],
  ['echo', /\b(post|caption|hashtag|instagram|tiktok|facebook|whatsapp status|flyer|poster|banner|graphic|social|promo|reel|image|picture|design)\b/],
  ['ledger', /\b(owe|owes|owing|debt|debtor|unpaid|outstanding|collect)\b/],
  ['bin', /\b(stock|restock|inventory|running out|run out|out of stock|expir|suppliers?|reorder)\b/],
  ['tally', /\b(sales|sold|revenue|profit|margin|expenses?|cash ?flow|takings|best ?seller|how much did i make)\b/],
  ['shift', /\b(staff|rota|roster|shift|employee|payday|salary)\b/],
  ['spark', /\b(website|site|web ?page|seo|domain|app|connector)\b/],
  ['scout', /\b(competitor|market price|search|look up|research|online|news|trend)\b/],
  ['pilot', /\b(deliver|delivery|rider|pickup|dispatch)\b/],
  ['sage', /\b(plan my|priorit|to-?do|schedule my)\b/],
  ['nib', /\b(teach|explain|how does|what is|learn)\b/],
];

function shorten(s: string, words = 6): string {
  const w = s.replace(/[?.!]+$/, '').trim().split(/\s+/);
  return w.slice(0, words).join(' ') + (w.length > words ? '…' : '');
}

function searchTopic(q: string): string {
  const t = q
    .replace(/^(please\s+)?(can you\s+|could you\s+)?(search|look up|find|google|check)\s+(the\s+)?(web|internet|online)?\s*(for|about)?\s*/i, '')
    .replace(/\b(online|on the web|on the internet)\b/gi, '')
    .trim();
  return shorten(t || q, 7);
}

function docKind(s: string): string {
  const m = /\b(invoice|quotation|quote|receipt|proposal|letter|report|policy|contract|cv|resume|price ?list|spreadsheet|statement)\b/.exec(s);
  if (!m) return 'document';
  const k = m[1].replace(/\s+/, ' ');
  return k === 'quotation' ? 'quote' : k === 'resume' ? 'CV' : k === 'cv' ? 'CV' : k;
}

function platform(s: string): string {
  if (/whatsapp/.test(s)) return 'WhatsApp status';
  if (/stor(y|ies)/.test(s)) return 'Instagram story';
  if (/tiktok|reel/.test(s)) return 'TikTok cover';
  if (/facebook/.test(s)) return 'Facebook';
  if (/\bx\b|twitter/.test(s)) return 'X';
  if (/linkedin/.test(s)) return 'LinkedIn';
  if (/flyer|poster/.test(s)) return 'flyer';
  return 'Instagram';
}

export function predictAgent(q: string): string | null {
  const s = ` ${q.toLowerCase()} `;
  for (const [id, re] of AGENT_HINTS) if (re.test(s)) return id;
  return null;
}

export function planThinking(input: ThinkInput): ThinkStep[] {
  const raw = String(input.question || '');
  const s = ` ${raw.toLowerCase()} `;
  const isHQ = input.room === 'mo' || input.room === 'crew';
  const name = (id: string) => (input.nameFor ? input.nameFor(id) : id.charAt(0).toUpperCase() + id.slice(1));
  const steps: ThinkStep[] = [];
  const agent = predictAgent(raw);

  if (isHQ) {
    steps.push({ text: `${name('mo')} is reading your request`, ms: 1200 });
    if (agent && agent !== 'mo') steps.push({ text: `Handing it to ${name(agent)}`, ms: 1300 });
  }

  // What they attached comes first: that is what the crew looks at.
  if (input.photos) {
    const receipt = /receipt|invoice|bill|price|tag|amount|total/.test(s);
    steps.push({ text: input.photos > 1 ? `Looking at your ${input.photos} photos` : 'Looking at your photo', ms: 2200 });
    if (receipt) steps.push({ text: 'Reading the items and amounts', ms: 2400 });
    else if (/post|caption|sell|product|flyer/.test(s)) steps.push({ text: 'Noting what stands out in the photo', ms: 2200 });
    else steps.push({ text: 'Working out what’s in it', ms: 2200 });
  }
  if (input.files?.length) {
    const f = input.files[0];
    steps.push({ text: /\.csv|\.tsv/i.test(f) ? `Reading the rows in ${shorten(f, 3)}` : `Reading ${shorten(f, 3)}`, ms: 2000 });
  }

  const site = /\b((?:https?:\/\/)?[a-z0-9-]+(?:\.[a-z0-9-]+)+)\b/i.exec(raw)?.[1];
  if (/\b(check|audit|review|scan|test)\b/.test(s) && (site || /website|site/.test(s))) {
    const host = site ? site.replace(/^https?:\/\//, '').replace(/\/.*$/, '') : 'your website';
    steps.push(
      { text: `Opening ${host}`, ms: 2200 },
      { text: 'Timing how fast it loads', ms: 2400 },
      { text: 'Testing the links', ms: 2800 },
      { text: 'Checking search and mobile basics', ms: 2400 },
      { text: 'Ranking what to fix first', ms: 0 }
    );
    return steps;
  }

  if (agent === 'echo' && /\b(post|flyer|poster|banner|graphic|image|picture|design|status|story|reel|cover)\b/.test(s)) {
    const p = platform(s);
    steps.push(
      { text: `Planning a ${p} design`, ms: 2200 },
      { text: 'Choosing colours and layout', ms: 2600 },
      { text: 'Creating the image', ms: 9000 },
      { text: `Sizing it for ${p}`, ms: 2500 },
      { text: 'Writing the caption and hashtags', ms: 0 }
    );
    return steps;
  }
  if (agent === 'echo') {
    steps.push({ text: 'Finding the right hook', ms: 2000 }, { text: 'Writing the caption', ms: 2400 }, { text: 'Picking hashtags', ms: 0 });
    return steps;
  }

  if (agent === 'brief') {
    const k = docKind(s);
    steps.push(
      { text: `Gathering the details for your ${k}`, ms: 2000 },
      { text: `Laying out the ${k}`, ms: 2600 },
      ...(/invoice|quote|quotation|receipt|price ?list|statement/.test(s)
        ? [{ text: 'Adding line items and totals', ms: 2800 }]
        : [{ text: 'Writing each section', ms: 3200 }]),
      { text: 'Getting it ready to open and download', ms: 0 }
    );
    return steps;
  }

  if (/\b(search|look up|google|online|on the web|news|latest|current price|market price|competitor)\b/.test(s)) {
    steps.push(
      { text: `Searching the web for “${searchTopic(raw)}”`, ms: 3200 },
      { text: 'Reading the top results', ms: 3000 },
      { text: 'Comparing sources', ms: 2400 },
      { text: 'Summarising what I found', ms: 0 }
    );
    return steps;
  }

  const byAgent: Record<string, string[]> = {
    ledger: ['Going through who owes you', 'Sorting by how long it’s overdue', 'Drafting the follow-ups'],
    bin: ['Checking your stock levels', 'Spotting items running low', 'Working out what to reorder'],
    tally: ['Reading your sales', /week/.test(s) ? 'Comparing with last week' : /month/.test(s) ? 'Comparing with last month' : 'Comparing with the last period', 'Working out profit and margins'],
    shift: ['Looking at your team and hours', 'Balancing the shifts', 'Laying out the rota'],
    pilot: ['Grouping orders by area', 'Ordering the route', 'Drafting rider instructions'],
    sage: ['Listing what’s on your plate', 'Sorting by what matters most', 'Fitting it into your day'],
    nib: ['Finding a simple way to explain it', 'Picking a local example', 'Keeping it short'],
    scout: ['Looking at your numbers', 'Thinking about what competitors do', 'Shortlisting ideas'],
    spark: ['Looking into the technical side', 'Checking the options', 'Writing clear steps'],
    stash: ["Looking at what comes in and goes out", "Working out a safe amount to set aside", "Setting up the savings plan"],
    tote: ["Checking your store and orders", "Spotting anything stuck", "Writing up what needs doing"],
    sum: ["Adding up your costs", "Working out the margin", "Suggesting a price"],
    dial: ["Thinking about who you are calling", "Picking the key points", "Drafting the call script"],
    brew: ["Catching up on what happened", "Picking what needs you today", "Brewing your round-up"],
    snap: ["Looking at the product", "Planning the shots", "Writing the description"],
    boost: ["Thinking about who to reach", "Sizing the budget", "Drafting the campaign plan"],
    fern: ["Looking at your regulars", "Thinking about what keeps them coming back", "Drafting the check-ins"],
  };
  const list = agent ? byAgent[agent] : null;
  if (list) {
    list.forEach((t, i) => steps.push({ text: t, ms: i === list.length - 1 ? 0 : 2200 }));
    return steps;
  }

  // General question or chat
  if (!input.photos && !input.files?.length) {
    steps.push({ text: raw.length > 4 ? `Thinking about “${shorten(raw, 5)}”` : 'Thinking', ms: 2000 });
  }
  steps.push({ text: 'Checking your business data', ms: 2000 }, { text: 'Putting the answer together', ms: 0 });
  return steps;
}

/** Shown after a while so long jobs don't look stuck. */
export function slowNote(elapsedMs: number, steps: ThinkStep[]): string {
  const heavy = steps.some((x) => /Creating the image|Testing the links|Searching the web/.test(x.text));
  if (elapsedMs > 25000) return 'Almost there';
  if (elapsedMs > 12000) return heavy ? 'This kind of task takes a little longer' : 'Still working on it';
  return '';
}
