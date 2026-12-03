/** Suggested next steps shown under the latest crew reply. */

const BY_AGENT: Record<string, string[]> = {
  mo: ['What should I focus on today?', 'Give me a quick business check'],
  tally: ['Compare with last week', 'Turn this into a sales report'],
  bin: ['Make a restock list', 'Which items are selling slowest?'],
  ledger: ['Draft a reminder for each customer', 'Make a statement of account'],
  shift: ['Make next week’s rota', 'Write an opening checklist'],
  pulse: ['What is the biggest risk right now?', 'Make this a monthly review'],
  nib: ['Give me a quick quiz', 'Explain it more simply'],
  brief: ['Make it more formal', 'Create an invoice too'],
  host: ['Write a booking reminder', 'Make it warmer'],
  kobo: ['Make a monthly budget sheet', 'How can I save more?'],
  sage: ['Plan tomorrow too', 'What can I drop this week?'],
  echo: ['Design a post for this', 'Plan this week’s posts'],
  scout: ['Search for competitor prices', 'Give me a bundle idea'],
  nest: ['Make a shopping list', 'Plan meals for the week'],
  juno: ['Make it shorter', 'Make it firmer'],
  pilot: ['Write the rider instructions', 'Draft the customer delivery message'],
  spark: ['Check my website', 'What should I fix first?'],
  stash: ["How much should I set aside each week?", "Make a savings plan sheet"],
  tote: ["Write listings for my top products", "Which orders need attention?"],
  sum: ["What if my costs go up 10%?", "Make a price list"],
  dial: ["Write the follow-up message", "Make the script shorter"],
  brew: ["What needs me most today?", "Give me an end-of-day wrap-up"],
  snap: ["Write the product description", "Give me a shot list"],
  boost: ["Write the ad copy", "Plan a smaller budget version"],
  fern: ["Draft a check-in for my regulars", "Give me a simple rewards idea"],
};

export function followUps(agent: string, text: string): string[] {
  const t = String(text || '').trim();
  if (!t || /\?\s*$/.test(t.split('\n').filter(Boolean).pop() || '')) return []; // the crew asked something: let the owner answer
  const out: string[] = [];
  if (/\[\[doc:/.test(t)) out.push('Change something in the document');
  if (/!\[[^\]]*\]\(https:/.test(t)) out.push('Make a WhatsApp status version', 'Write 3 more caption options');
  for (const s of BY_AGENT[String(agent || '').toLowerCase()] || BY_AGENT.mo) out.push(s);
  return Array.from(new Set(out)).slice(0, 3);
}
