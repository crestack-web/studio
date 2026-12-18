'use client';

import React from 'react';
import { SiteNav, SiteFooter, SiteCta } from '@/app/welcome/components/SiteChrome';
import '@/app/welcome/welcome-new.css';
import '@/app/welcome/welcome-form.css';

export default function TermsPage() {
  return (
    <div className="bw">
      <div className="w">
        <SiteNav />
      </div>

      <main>
        <div className="legal-wrap">
          <h1>Terms of Service</h1>
          <p className="legal-meta">Last updated: September 27, 2026</p>

          <div className="legal-content">
            <p>
              Please read these Terms of Service (&quot;Terms&quot;) carefully before using Busmo. By accessing or using our website, mobile applications, or any related services (collectively, the &quot;Service&quot;), you agree to be bound by these Terms. If you do not agree, do not use the Service.
            </p>

            <h2>1. About Busmo</h2>
            <p>
              Busmo is a business clarity and management platform operated in Nigeria. The Service helps business owners track sales, inventory, cash, staff activity, and related operational data, and may include AI-powered insights (including features referred to as &quot;MO&quot;). References to &quot;Busmo,&quot; &quot;we,&quot; &quot;us,&quot; or &quot;our&quot; mean the entity providing the Service. &quot;You&quot; means the individual or legal entity using the Service.
            </p>

            <h2>2. Eligibility and Accounts</h2>
            <p>
              You must be at least 18 years old and capable of forming a binding contract to use the Service. You are responsible for maintaining the confidentiality of your account credentials and for all activity under your account. You must provide accurate registration information and notify us promptly of any unauthorized use.
            </p>

            <h2>3. Subscriptions, Trials, and Payment</h2>
            <p>
              Some features require a paid subscription. Pricing, plan limits, and billing cycles are described on our pricing page or in your account. Free trials, if offered, convert to paid plans unless cancelled before the trial ends according to the process we provide. Fees are non-refundable except where required by applicable law or expressly stated by us. We may change prices with reasonable notice for renewals.
            </p>

            <h2>4. Acceptable Use</h2>
            <p>You agree not to:</p>
            <ul>
              <li>Use the Service for any unlawful purpose or in violation of Nigerian or other applicable law</li>
              <li>Attempt to gain unauthorized access to systems, data, or other users&apos; accounts</li>
              <li>Upload malware, scrape the Service in an abusive way, or interfere with its operation</li>
              <li>Misrepresent your identity or affiliation, or use the Service to harass others</li>
              <li>Resell or sublicense the Service except as expressly permitted in writing</li>
            </ul>

            <h2>5. Your Data</h2>
            <p>
              You retain ownership of business data you submit to the Service (&quot;Customer Data&quot;). You grant us a limited license to host, process, and display Customer Data solely to provide and improve the Service. Our collection and use of personal data is described in our <a href="/privacy">Privacy Policy</a>. You are responsible for the accuracy of Customer Data and for having the rights to submit it.
            </p>

            <h2>6. Intellectual Property</h2>
            <p>
              The Service, including software, design, trademarks, and content (excluding Customer Data), is owned by Busmo or its licensors. You may not copy, modify, reverse engineer, or create derivative works of the Service except as allowed by law or with our written consent.
            </p>

            <h2>7. Third-Party Services</h2>
            <p>
              The Service may integrate with third-party tools (for example payment processors, messaging, or analytics). Those services are governed by their own terms. We are not responsible for third-party services.
            </p>

            <h2>8. Disclaimers</h2>
            <p>
              The Service is provided &quot;as is&quot; and &quot;as available.&quot; We do not warrant that the Service will be uninterrupted, error-free, or that insights (including AI-generated suggestions) will be complete or suitable for every decision. Busmo is a management and visibility tool; it does not replace professional accounting, legal, or tax advice.
            </p>

            <h2>9. Limitation of Liability</h2>
            <p>
              To the maximum extent permitted by applicable law, Busmo and its suppliers shall not be liable for any indirect, incidental, special, consequential, or punitive damages, or for loss of profits, data, or business opportunity, arising from your use of or inability to use the Service. Our total liability for any claim relating to the Service shall not exceed the amounts you paid us for the Service in the twelve (12) months preceding the claim.
            </p>

            <h2>10. Termination</h2>
            <p>
              You may stop using the Service at any time. We may suspend or terminate access if you breach these Terms, fail to pay fees when due, or if we discontinue the Service. Upon termination, your right to use the Service ends. Provisions that by their nature should survive (including ownership, disclaimers, and liability limits) will survive.
            </p>

            <h2>11. Changes</h2>
            <p>
              We may update these Terms from time to time. We will post the updated Terms on this page and update the &quot;Last updated&quot; date. Continued use after changes constitutes acceptance of the revised Terms where permitted by law.
            </p>

            <h2>12. Governing Law</h2>
            <p>
              These Terms are governed by the laws of the Federal Republic of Nigeria. Disputes shall be subject to the exclusive jurisdiction of the courts of Nigeria, without prejudice to mandatory consumer protections that may apply.
            </p>

            <h2>13. Contact</h2>
            <p>
              For questions about these Terms, contact us at <a href="mailto:support@busmo.io">support@busmo.io</a> or via the Help Center on our website.
            </p>
          </div>
        </div>
      </main>

      <div className="w">
        <SiteCta />
        <SiteFooter />
      </div>
    </div>
  );
}
