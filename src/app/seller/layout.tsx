import type { Metadata } from 'next';
import '../welcome/styles/globals.css';
import React from 'react';

export const metadata: Metadata = {
  title: 'Busmo Market — Launch Your Online Store',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
