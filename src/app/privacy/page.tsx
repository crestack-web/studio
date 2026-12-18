'use client';

import React from 'react';
import { SiteNav, SiteFooter, SiteCta } from '@/app/welcome/components/SiteChrome';
import '@/app/welcome/welcome-new.css';
import '@/app/welcome/welcome-form.css';

export default function PrivacyPage() {
  return (
    <div className="bw">
      <div className="w">
        <SiteNav />
      </div>

      <main>
        <div className="legal-wrap">
          <h1>Privacy Policy</h1>
          <p className="legal-meta">Last updated: September 27, 2026</p>

          <div className="legal-content">
            <p>
              Busmo (&quot;we,&quot; &quot;us,&quot; or &quot;our&quot;) respects your privacy. This Privacy Policy explains how we collect, use, store, and share information when you use our website, mobile apps, and related services (the &quot;Service&quot;). By using the Service, you agree to this Policy. For terms governing use of the Service, see our <a href="/terms">Terms of Service</a>.
            </p>

            <h2>1. Information We Collect</h2>
            <p><strong>Account and profile information.</strong> When you register or manage an account, we may collect your name, email address, phone number, business name, and similar details.</p>
            <p><strong>Business and operational data.</strong> To provide the Service, we process data you enter or generate, such as sales, inventory, staff activity, expenses, and related records (&quot;Customer Data&quot;).</p>
            <p><strong>Usage and device data.</strong> We may collect log data, device type, browser, IP address, approximate location, and how you interact with the Service (for example feature usage and diagnostics).</p>
            <p><strong>Communications.</strong> If you contact support or use in-app messaging, we keep those communications as needed to help you.</p>
            <p><strong>Payment information.</strong> Payments are typically processed by third-party providers. We receive limited billing metadata (for example plan, status, invoices) and do not store full card numbers on our servers when a processor handles checkout.</p>

            <h2>2. How We Use Information</h2>
            <p>We use information to:</p>
            <ul>
              <li>Provide, operate, secure, and improve the Service</li>
              <li>Authenticate users and manage accounts and subscriptions</li>
              <li>Generate insights, reports, and AI-assisted features (for example MO) based on Customer Data you provide</li>
              <li>Send service notices, security alerts, and support responses</li>
              <li>Send product updates or marketing communications where permitted (you may opt out of marketing emails)</li>
              <li>Comply with law and enforce our Terms</li>
            </ul>

            <h2>3. Legal Bases (where applicable)</h2>
            <p>
              Where required, we process personal data based on contract performance (to deliver the Service), legitimate interests (security, improvement, fraud prevention), consent (where we ask for it), and legal obligations.
            </p>

            <h2>4. Sharing of Information</h2>
            <p>We do not sell your personal information. We may share information with:</p>
            <ul>
              <li><strong>Service providers</strong> who help us host, process payments, send messages, or analyze usage, under contractual obligations to protect data</li>
              <li><strong>Your organization</strong> if you use Busmo as part of a business account (admins or authorized users may access relevant data)</li>
              <li><strong>Legal and safety</strong> when required by law, or to protect rights, safety, and the integrity of the Service</li>
              <li><strong>Business transfers</strong> in connection with a merger, acquisition, or asset sale, subject to appropriate safeguards</li>
            </ul>

            <h2>5. Data Retention</h2>
            <p>
              We retain information for as long as your account is active and as needed to provide the Service, comply with legal obligations, resolve disputes, and enforce agreements. You may request deletion of your account; some records may be retained where law requires or for legitimate backup and audit purposes.
            </p>

            <h2>6. Security</h2>
            <p>
              We implement technical and organizational measures designed to protect information against unauthorized access, loss, or alteration. No method of transmission or storage is completely secure; we encourage strong passwords and careful account practices.
            </p>

            <h2>7. International Transfers</h2>
            <p>
              We primarily operate in Nigeria. If data is processed in other countries, we take steps intended to ensure appropriate protection consistent with this Policy and applicable law.
            </p>

            <h2>8. Your Rights and Choices</h2>
            <p>
              Depending on applicable law, you may have the right to access, correct, update, or delete personal data we hold about you, or to object to or restrict certain processing. You can update many account details in the product or by contacting us. Marketing emails include an unsubscribe option.
            </p>

            <h2>9. Children</h2>
            <p>
              The Service is not directed to individuals under 18. We do not knowingly collect personal information from children. If you believe a child has provided us data, contact us and we will take appropriate steps.
            </p>

            <h2>10. Cookies and Similar Technologies</h2>
            <p>
              We use cookies and similar technologies for authentication, preferences, analytics, and security. You can control cookies through your browser settings; disabling some cookies may affect how the Service works.
            </p>

            <h2>11. Changes to This Policy</h2>
            <p>
              We may update this Privacy Policy from time to time. We will post the revised Policy on this page and update the &quot;Last updated&quot; date. Material changes may be communicated through the Service or by email where appropriate.
            </p>

            <h2>12. Contact Us</h2>
            <p>
              For privacy questions or requests, contact us at <a href="mailto:support@busmo.io">support@busmo.io</a> or through the Help Center on our website.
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
