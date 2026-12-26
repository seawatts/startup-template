'use client';

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@seawatts/ui/card';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ProviderButtons } from '~/components/auth/provider-buttons';

export default function SignUpPage() {
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get('callbackUrl') || '/app/onboarding';

  return (
    <Card className="border-border/50 shadow-xl">
      <CardHeader className="space-y-1 text-center">
        <CardTitle className="text-2xl font-bold tracking-tight">
          Create an account
        </CardTitle>
        <CardDescription>Get started with your free account</CardDescription>
      </CardHeader>
      <CardContent>
        <ProviderButtons callbackUrl={callbackUrl} />
      </CardContent>
      <CardFooter className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground text-center">
          Already have an account?{' '}
          <Link
            className="text-primary underline-offset-4 hover:underline"
            href={`/sign-in${callbackUrl !== '/app/onboarding' ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : ''}`}
          >
            Sign in
          </Link>
        </p>
        <p className="text-xs text-muted-foreground text-center">
          By creating an account, you agree to our{' '}
          <Link
            className="underline underline-offset-4 hover:text-primary"
            href="/terms-of-service"
          >
            Terms of Service
          </Link>{' '}
          and{' '}
          <Link
            className="underline underline-offset-4 hover:text-primary"
            href="/privacy-policy"
          >
            Privacy Policy
          </Link>
        </p>
      </CardFooter>
    </Card>
  );
}
