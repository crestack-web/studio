import type { Metadata } from 'next';
import '../welcome/styles/globals.css';

export const metadata: Metadata = {
  title: 'Software plans — Busmo',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
