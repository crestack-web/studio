import type { Metadata } from 'next';
import '../welcome/styles/globals.css';
import React from 'react';

export const metadata: Metadata = {
  title: 'Invest in Africa’s Growth Engine — Busmo',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
