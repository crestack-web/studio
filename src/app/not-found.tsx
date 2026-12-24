'use client';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F7F5] px-4">
      <div className="w-full max-w-md rounded-3xl border border-[#E7E5E0] bg-white px-6 py-12 text-center shadow-sm sm:px-10">
        <h1 className="text-7xl font-bold tracking-tight text-[#191919] mb-4">404</h1>
        <h2 className="text-2xl font-semibold tracking-tight text-[#191919] mb-4">Page Not Found</h2>
        <p className="text-[#5F5E5A] leading-relaxed mb-8 max-w-md mx-auto">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <a 
          href="/welcome"
          className="inline-flex min-h-[48px] items-center justify-center px-8 py-3 bg-[#6B3FE7] text-white font-semibold rounded-full hover:bg-[#4B24C1] transition-colors"
        >
          Go to Homepage
        </a>
      </div>
    </div>
  );
}
