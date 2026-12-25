import { Button } from '@seawatts/ui/button';
import { H2, P } from '@seawatts/ui/custom/typography';
import { type ErrorComponentProps, useRouter } from '@tanstack/react-router';

/** Shown in place of the part of a page that failed. */
export function ErrorPage({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="flex min-h-[400px] flex-col items-center justify-center gap-4 px-4 text-center">
      <H2>Something went wrong</H2>
      <P className="text-muted-foreground">
        This part of the page didn't load. Try again in a moment.
      </P>
      <Button
        onClick={() => {
          reset();
          void router.invalidate();
        }}
      >
        Try again
      </Button>
    </div>
  );
}
