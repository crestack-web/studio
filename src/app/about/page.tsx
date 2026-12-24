
"use client";

import InvestorLayout from '@/components/app/investor-layout';
import { Card, CardContent } from '@/components/ui/card';
import { Users, Rocket, Eye } from 'lucide-react';
import { useState, useEffect } from 'react';
import { PublicLangProvider, PublicLanguagePicker, usePublicLang } from '@/lib/i18n/PublicLang';

export default function AboutUsPage() {
  return (
    <PublicLangProvider>
      <AboutInner />
    </PublicLangProvider>
  );
}

function AboutInner() {
  const { t } = usePublicLang();
  return (
    <InvestorLayout>
      <div className="py-14 sm:py-20">
        <section className="text-center">
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl font-headline">
            {t('About Busmo')}
          </h1>
          <p className="mt-6 max-w-3xl mx-auto text-lg text-muted-foreground">
            {t('We are dedicated to empowering small and medium-sized businesses across Africa by providing simple, powerful tools to achieve financial clarity and unlock growth.')}
          </p>
        </section>

        <section className="mt-20 max-w-3xl mx-auto rounded-3xl border border-[#E7E5E0] bg-white p-8 sm:p-12 shadow-sm">
          <h2 className="text-3xl font-bold text-center font-headline">{t('Our Mission')}</h2>
          <div className="mt-8 text-center text-muted-foreground text-lg">
            <p>
              {t('Our mission is to be the financial command center for every small business in Africa. We believe that by transforming complex data into clear, actionable insights, we can help entrepreneurs make smarter decisions, grow sustainably, and access the capital they need to thrive. We are committed to building tools that are not only powerful but also accessible and intuitive for the real-world business owner.')}
            </p>
          </div>
        </section>

        <section className="mt-20 pb-20">
          <h2 className="text-3xl font-bold text-center font-headline">{t('Our Values')}</h2>
          <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-5">
            <Card className="rounded-3xl border-[#E7E5E0] bg-white shadow-sm">
              <CardContent className="p-8 text-center">
                <Users className="w-10 h-10 text-[#6B3FE7] mx-auto mb-4" />
                <h3 className="text-xl font-semibold">{t('Owner-Centric')}</h3>
                <p className="mt-2 text-muted-foreground">
                  {t('We build for the business owner, not the accountant. Our focus is on providing immediate answers and clarity, not complex reports.')}
                </p>
              </CardContent>
            </Card>
            <Card className="rounded-3xl border-[#E7E5E0] bg-white shadow-sm">
              <CardContent className="p-8 text-center">
                <Rocket className="w-10 h-10 text-[#6B3FE7] mx-auto mb-4" />
                <h3 className="text-xl font-semibold">{t('Simplicity is Power')}</h3>
                <p className="mt-2 text-muted-foreground">
                  {t('We believe the most powerful tools are the ones that are easy to use every day. We strip away complexity to deliver essential insights.')}
                </p>
              </CardContent>
            </Card>
            <Card className="rounded-3xl border-[#E7E5E0] bg-white shadow-sm">
              <CardContent className="p-8 text-center">
                <Eye className="w-10 h-10 text-[#6B3FE7] mx-auto mb-4" />
                <h3 className="text-xl font-semibold">{t('Transparency Builds Trust')}</h3>
                <p className="mt-2 text-muted-foreground">
                  {t('From financial data to investment opportunities, we create a transparent ecosystem where businesses and investors can connect with confidence.')}
                </p>
              </CardContent>
            </Card>
          </div>
        </section>
        <div className="mt-10 flex justify-center">
          <PublicLanguagePicker />
        </div>
      </div>
    </InvestorLayout>
  );
}
