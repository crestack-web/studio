import React from 'react';

interface InvestorLayoutProps {
  children: React.ReactNode;
}

export default function InvestorLayout({ children }: InvestorLayoutProps) {
  return (
    <div className="min-h-screen bg-[#F7F7F5] text-[#191919]">
      <header className="border-b border-[#E7E5E0] bg-white">
        <div className="mx-auto w-full max-w-6xl px-5 py-4">
          <p className="text-xl font-bold tracking-tight text-[#6B3FE7]">Busmo</p>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-5">
        {children}
      </main>
    </div>
  );
}
