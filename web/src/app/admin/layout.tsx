import type { Metadata } from 'next';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { authOptions } from '@/lib/auth-options';
import { USER_ROLES } from '@/lib/constants';
import { AdminNav } from '@/components/layout/AdminNav';
import { hasUsableMongoUri } from '@/lib/mongo-uri';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  if (!session || session.user?.role !== USER_ROLES.ADMIN) {
    redirect('/auth/signin?callbackUrl=/admin');
  }

  if (!hasUsableMongoUri()) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-xl font-semibold text-gray-900">Database connection unavailable</h1>
        <p className="mt-2 text-gray-600">
          Production <code className="rounded bg-gray-100 px-1 text-sm">MONGODB_URI</code> is missing
          or invalid (must start with <code className="rounded bg-gray-100 px-1 text-sm">mongodb+srv://</code> or{' '}
          <code className="rounded bg-gray-100 px-1 text-sm">mongodb://</code>, with no wrapping quotes).
          Fix it in Vercel → Project Settings → Environment Variables, then redeploy.
        </p>
        <Link href="/dashboard" className="btn-secondary mt-6 inline-flex">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-0 w-full max-w-7xl overflow-x-hidden px-3 py-4 sm:px-6 sm:py-8 lg:px-8">
      <div className="mb-4 flex flex-col gap-3 border-b border-gray-200 pb-4 sm:mb-6 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-lg font-bold text-gray-900 sm:text-xl">Admin</h1>
        <Link
          href="/dashboard"
          className="flex min-h-11 shrink-0 items-center text-sm text-gray-600 hover:underline sm:min-h-[44px]"
        >
          Back to Dashboard
        </Link>
      </div>
      <AdminNav />
      <main className="min-w-0 pb-6">{children}</main>
    </div>
  );
}
