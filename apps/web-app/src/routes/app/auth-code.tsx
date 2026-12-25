import { createFileRoute } from '@tanstack/react-router';
import { AuthCodeContent } from '~/components/app/auth-code/auth-code-content';
import { SignInDifferentAccountButton } from '~/components/app/auth-code/sign-in-different-account-button';

export const Route = createFileRoute('/app/auth-code')({
  component: AuthCodePage,
});

function AuthCodePage() {
  return (
    <main className="container grid min-h-screen place-items-center mx-auto">
      <div className="flex w-full max-w-md flex-col items-center gap-8">
        <div className="flex flex-col gap-4 items-center justify-center w-full">
          <AuthCodeContent />
          <SignInDifferentAccountButton />
        </div>
      </div>
    </main>
  );
}
