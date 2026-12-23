
import type {NextConfig} from 'next';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

function resolveFirebaseProjectId(): string {
  const firebaseConfig = process.env.FIREBASE_CONFIG;
  if (firebaseConfig) {
    try {
      const parsed = JSON.parse(firebaseConfig);
      if (parsed?.projectId) return String(parsed.projectId);
    } catch {
      // ignore
    }
  }

  try {
    const rcPath = join(__dirname, '.firebaserc');
    const rc = JSON.parse(readFileSync(rcPath, 'utf8'));
    const projectId = rc?.projects?.default;
    if (projectId) return String(projectId);
  } catch {
    // ignore
  }

  return process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'bizassistant2-62305643-adad7';
}

const firebaseProjectId = resolveFirebaseProjectId();
const firebaseFunctionsRegion = process.env.FIREBASE_FUNCTIONS_REGION || 'us-central1';
const firebaseFunctionsBaseUrl = `https://${firebaseFunctionsRegion}-${firebaseProjectId}.cloudfunctions.net`;

const nextConfig: NextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  async redirects() {
    return [
      // Dead / duplicate / mock surfaces (feature-justification audit
      // 2026-12-23). Non-permanent so each is trivially reversible.
      { source: '/plans', destination: '/pricing', permanent: false },
      { source: '/plans/subscribe', destination: '/subscribe', permanent: false },
      { source: '/signup', destination: '/welcome/signup', permanent: false },
      { source: '/role', destination: '/login', permanent: false },
      { source: '/record-sale', destination: '/owner/dashboard', permanent: false },
      { source: '/record-expense', destination: '/owner/dashboard', permanent: false },
      { source: '/capital', destination: '/owner/dashboard', permanent: false },
      { source: '/customer', destination: '/welcome/support', permanent: false },
      { source: '/customer/:path*', destination: '/welcome/support', permanent: false },
      // Landing-page rename only (not full app tree — login/dashboard stay under industries internally)
      {
        source: '/industries',
        destination: '/solutions',
        permanent: true,
      },
      {
        source: '/industries/business',
        destination: '/solutions/business',
        permanent: true,
      },
      {
        source: '/industries/hospitality',
        destination: '/solutions/hospitality',
        permanent: true,
      },
      {
        source: '/industries/healthcare',
        destination: '/solutions/healthcare',
        permanent: true,
      },
      {
        source: '/industries/professional',
        destination: '/solutions/professional',
        permanent: true,
      },
      {
        source: '/industries/education',
        destination: '/solutions/education',
        permanent: true,
      },
      {
        source: '/industries/agriculture',
        destination: '/solutions/agriculture',
        permanent: true,
      },
      {
        source: '/sell',
        destination: 'https://mo-sell.store/',
        permanent: true,
      },
      {
        source: '/sell/:path*',
        destination: 'https://mo-sell.store/:path*',
        permanent: true,
      },
      {
        source: '/sell-login',
        destination: 'https://mo-sell.store/login',
        permanent: true,
      },
      {
        source: '/sell-signup',
        destination: 'https://mo-sell.store/signup',
        permanent: true,
      },
      {
        source: '/sell-welcome',
        destination: 'https://mo-sell.store/',
        permanent: true,
      },
      {
        source: '/sell-subscribe',
        destination: 'https://mo-sell.store/subscribe',
        permanent: true,
      },
      {
        source: '/sell-subscribe/:path*',
        destination: 'https://mo-sell.store/subscribe/:path*',
        permanent: true,
      },
    ];
  },
  async rewrites() {
    const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;
    // afterFiles behavior: real /solutions and /solutions/{product} pages win;
    // deeper paths (login, dashboard, front-desk) fall through to industries.
    const rewrites = [
      {
        source: '/solutions/:path*',
        destination: '/industries/:path*',
      },
      {
        source: '/api/initializePayment',
        destination: `${firebaseFunctionsBaseUrl}/initializePayment`,
      },
      {
        source: '/api/verifyPayment',
        destination: `${firebaseFunctionsBaseUrl}/verifyPayment`,
      },
      {
        source: '/api/fetchBankList',
        destination: `${firebaseFunctionsBaseUrl}/fetchBankList`,
      },
      {
        source: '/api/verifyBankAccount',
        destination: `${firebaseFunctionsBaseUrl}/verifyBankAccount`,
      },
      {
        source: '/api/sendAdminSignInLink',
        destination: `${firebaseFunctionsBaseUrl}/sendAdminSignInLink`,
      },
      {
        source: '/api/sendStaffSignInLink',
        destination: `${firebaseFunctionsBaseUrl}/sendStaffSignInLink`,
      },
      {
        source: '/api/sendEmailVerification',
        destination: `${firebaseFunctionsBaseUrl}/sendEmailVerification`,
      },
      {
        source: '/api/sendPasswordReset',
        destination: `${firebaseFunctionsBaseUrl}/sendPasswordReset`,
      },
      {
        source: '/api/claimReferral',
        destination: `${firebaseFunctionsBaseUrl}/claimReferral`,
      },
      {
        source: '/api/ensureReferralCode',
        destination: `${firebaseFunctionsBaseUrl}/ensureReferralCode`,
      },
      {
        source: '/api/adminRecordReferralPayout',
        destination: `${firebaseFunctionsBaseUrl}/adminRecordReferralPayout`,
      },
      {
        source: '/api/createProduct',
        destination: `${firebaseFunctionsBaseUrl}/createProduct`,
      },
      {
        source: '/api/getProducts',
        destination: `${firebaseFunctionsBaseUrl}/getProducts`,
      },
      {
        source: '/api/sendOtpLogin',
        destination: `${firebaseFunctionsBaseUrl}/sendOtpLogin`,
      },
    ];

    if (posthogHost) {
      rewrites.push(
        {
          source: '/ingest/static/:path*',
          destination: `${posthogHost}/static/:path*`,
        },
        {
          source: '/ingest/array/:path*',
          destination: `${posthogHost}/array/:path*`,
        },
        {
          source: '/ingest/:path*',
          destination: `${posthogHost}/:path*`,
        }
      );
    }

    return rewrites;
  },
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'placehold.co',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'storage.googleapis.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'firebasestorage.googleapis.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'gazettengr.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'flagcdn.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;
