
"use client";

import InvestorLayout from '@/components/app/investor-layout';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { PublicLangProvider, PublicLanguagePicker, usePublicLang } from '@/lib/i18n/PublicLang';

const faqItems = [
    { value: 'item-1', question: "Is Busmo another accounting app?", answer: "No. Busmo is designed for business clarity, not complex accounting. We focus on the key metrics you need to make decisions—daily profit, cash flow, and inventory—without the confusing jargon or features built for accountants." },
    { value: 'item-2', question: "Can I use Busmo if I work offline?", answer: "Yes. Busmo is designed to be offline-first. You can record sales, track expenses, and manage inventory even without an internet connection. Your data will sync automatically and securely once you're back online." },
    { value: 'item-3', question: "Is my business data safe?", answer: "Absolutely. We use industry-standard encryption and security protocols to protect your data. Your business information is yours alone, and we are committed to keeping it safe, secure, and private." },
    { value: 'item-4', question: "What if I sell services, not products?", answer: "While Busmo is optimized for product-based businesses with inventory, you can absolutely use it to track all your income (sales) and expenses to understand your profitability. The inventory-specific features can simply be ignored." },
    { value: 'item-5', question: "How do I start selling on the Busmo Market?", answer: "From your owner dashboard, navigate to 'My Market' and follow the steps in the settings to activate your store, set up your profile, and list your products." },
];

export default function HelpCenterPage() {
  return (
    <PublicLangProvider>
      <HelpCenterInner />
    </PublicLangProvider>
  );
}

function HelpCenterInner() {
  const { t } = usePublicLang();
  return (
    <InvestorLayout>
      <div className="py-14 sm:py-20">
        <section className="text-center">
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl font-headline">
            {t('Help Center')}
          </h1>
          <p className="mt-6 max-w-2xl mx-auto text-lg text-muted-foreground">
            {t("Have a question? We're here to help. Find answers to common questions below.")}
          </p>
        </section>

        <section className="mt-14 max-w-3xl mx-auto rounded-3xl border border-[#E7E5E0] bg-white px-6 py-4 sm:px-10 shadow-sm">
            <h2 className="text-2xl font-bold font-headline mb-6 text-center">{t('Frequently Asked Questions')}</h2>
            <Accordion type="single" collapsible className="w-full">
                {faqItems.map(item => (
                <AccordionItem key={item.value} value={item.value}>
                    <AccordionTrigger className="text-base sm:text-lg font-semibold text-start py-5">{t(item.question)}</AccordionTrigger>
                    <AccordionContent className="text-base leading-relaxed text-muted-foreground pb-6">
                        {t(item.answer)}
                    </AccordionContent>
                </AccordionItem>
                ))}
            </Accordion>
        </section>

        <section className="mt-16 pb-20 text-center">
             <h2 className="text-2xl font-bold font-headline">{t('Still have questions?')}</h2>
             <p className="mt-2 text-muted-foreground">{t('Our support team is ready to assist you.')}</p>
             <p className="mt-4 font-semibold">
               {t('Contact us at:')}{' '}
               <a href="mailto:support@busmo.io" className="text-[#6B3FE7] hover:underline">support@busmo.io</a>
             </p>
        </section>

        <div className="mt-10 flex justify-center">
          <PublicLanguagePicker />
        </div>
      </div>
    </InvestorLayout>
  );
}
