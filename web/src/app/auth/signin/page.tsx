'use client';

import { useState, Suspense, useEffect } from 'react';
import { signIn } from 'next-auth/react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import SocialAuthButtons from '@/components/auth/SocialAuthButtons';
import { OpenInApp } from '@/components/auth/OpenInApp';

function SignInForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get('callbackUrl') || '/dashboard';
  useEffect(() => {
    if (searchParams.get('verified') === '1') setSuccess('Your email is verified. You can sign in now.');
    if (searchParams.get('reset') === '1') setSuccess('Your password has been reset. You can sign in now.');
  }, [searchParams]);

  const urlError = searchParams.get('error');
  const isVerificationError = urlError === 'InvalidOrExpired' || urlError === 'InvalidVerification' || urlError === 'VerificationFailed';
  const isOAuthCallbackError = urlError === 'OAuthCallback';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    const res = await signIn('credentials', { email, password, redirect: false, callbackUrl });
    setLoading(false);
    if (res?.error) {
      const msg = typeof res.error === 'string' ? res.error : '';
      setError(msg === 'CredentialsSignin' ? 'Invalid Credentials' : msg || 'Invalid Credentials');
      return;
    }
    if (res?.ok) window.location.href = callbackUrl;
  }

  return (
    <div className="mx-auto flex min-h-[80vh] max-w-md flex-col justify-center px-4 py-12">
      <h1 className="text-2xl font-bold text-gray-900">Sign in</h1>
      <p className="mt-2 text-gray-600">Sign in to manage your listings, save favorites, and more.</p>
      <p className="mt-1 text-xs text-gray-500">
        By signing in you agree to our <Link href="/terms" className="text-primary-600 hover:underline">Terms of Service</Link> and <Link href="/privacy" className="text-primary-600 hover:underline">Privacy Policy</Link>.
      </p>

      {searchParams.get('app') === '1' && <OpenInApp deepLink="digitproperties://auth/signin" />}

      <SocialAuthButtons callbackUrl={callbackUrl} />

      <p className="mt-6 text-center text-sm text-gray-500">or continue with email</p>

      <form onSubmit={handleSubmit} className="mt-4 space-y-6">
        {success && (
          <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
            {success}
          </div>
        )}
        {isVerificationError && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            That verification link is invalid or expired.{' '}
            <Link href="/auth/resend-verification" className="font-medium text-primary-600 underline">
              Send a new verification email
            </Link>
          </div>
        )}
        {isOAuthCallbackError && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Sign-in with Google or another provider did not complete. Please try again or sign in with your email and password below.
          </div>
        )}
        {error && (
          <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-gray-700">
            Email
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="input mt-1"
          />
        </div>
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="password" className="block text-sm font-medium text-gray-700">
              Password
            </label>
            <Link href="/auth/forgot-password" className="text-sm font-medium text-primary-600 hover:underline">
              Forgot password?
            </Link>
          </div>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="input mt-1"
          />
        </div>
        <button type="submit" disabled={loading} className="btn-primary w-full">
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
      </form>

      <div className="mt-6">
        <p className="text-center text-sm text-gray-600">
          Don&apos;t have an account?{' '}
          <Link href="/auth/signup" className="font-medium text-primary-600 hover:underline">
            Sign up
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function SignInPage() {
  return (
    <Suspense fallback={<div className="mx-auto flex min-h-[80vh] max-w-md items-center justify-center">Loading...</div>}>
      <SignInForm />
    </Suspense>
  );
}
