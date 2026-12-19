import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/Providers';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { siteMetadataBase, siteOrigin } from '@/lib/site-metadata';
import { GoogleTagManager, GoogleTagManagerNoScript } from '@/components/GoogleTagManager';
import { GoogleAdSense } from '@/components/GoogleAdSense';
import { getAdsenseEnabled } from '@/lib/adsense-enabled';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildOrganizationJsonLd, buildWebSiteJsonLd } from '@/lib/seo/structured-data';
import { TWITTER_HANDLE } from '@/lib/constants';
import { Snowfall } from '@/components/festive/Snowfall';
import { FESTIVE_ENABLED } from '@/lib/festive';

const inter = Inter({ subsets: ['latin'], variable: '--font-geist-sans' });

const siteUrl = siteOrigin();
const fbAppId = process.env.NEXT_PUBLIC_FACEBOOK_APP_ID?.trim();

export const metadata: Metadata = {
  metadataBase: siteMetadataBase(),
  title: { default: 'Digit Properties | Buy, Sell, Rent Properties in Nigeria', template: '%s | Digit Properties' },
  description:
    'Find your dream property in Nigeria. Browse apartments, houses, land, and commercial properties for sale and rent. Lagos, Abuja, Port Harcourt and more.',
  icons: {
    icon: '/logo.svg',
    apple: '/logo.svg',
  },
  openGraph: {
    type: 'website',
    title: 'Digit Properties | Buy, Sell, Rent in Nigeria',
    description: 'Nigeria\'s premier real estate platform. Find apartments, houses, land for sale and rent.',
    url: siteUrl,
    siteName: 'Digit Properties',
    locale: 'en_NG',
  },
  twitter: {
    card: 'summary_large_image',
    site: TWITTER_HANDLE,
    creator: TWITTER_HANDLE,
    title: 'Digit Properties | Nigeria Real Estate',
    description: 'Browse properties for sale and rent across Nigeria.',
  },
  robots: { index: true, follow: true },
  ...(fbAppId ? { facebook: { appId: fbAppId } } : {}),
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const adsenseEnabled = await getAdsenseEnabled();
  return (
    <html lang="en" className={inter.variable}>
      <body className={`min-h-screen ${FESTIVE_ENABLED ? 'bg-[#eef3fb]' : 'bg-gray-50'} text-gray-900 antialiased`}>
        <JsonLd data={[buildOrganizationJsonLd(), buildWebSiteJsonLd()]} />
        <GoogleTagManager />
        <GoogleTagManagerNoScript />
        {adsenseEnabled ? <GoogleAdSense /> : null}
        <Providers>
          <Snowfall />
          <div className="flex min-h-screen flex-col">
            <Header />
            <main className="flex-1">{children}</main>
            <Footer />
          </div>
        </Providers>
      </body>
    </html>
  );
}
