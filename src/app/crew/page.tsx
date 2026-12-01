import type { Metadata } from 'next';
import CrewApp from './CrewApp';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Busmo Crew | Your AI team for sales, stock and money',
  description:
    'Mo, Tally, Bin and Ledger work from your real Busmo books: daily briefs, stock checks and debt follow-ups, with nothing sent or paid without your approval.',
};

export default function Page() {
  return <CrewApp />;
}
