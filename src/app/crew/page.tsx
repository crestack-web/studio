import type { Metadata } from 'next';
import CrewApp from './CrewApp';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Busmo Crew | Your AI crew for work and life',
  description:
    'Build a crew of AI teammates you can name and shape. Ask them anything, hire them for jobs, and nothing is sent, ordered or paid without your approval.',
};

export default function Page() {
  return <CrewApp />;
}
