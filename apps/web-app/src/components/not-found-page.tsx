import { Button } from '@seawatts/ui/button';
import { Link } from '@seawatts/ui/custom/link';
import { H2, P } from '@seawatts/ui/custom/typography';

/** An address that names nothing, or something this person can't see. */
export function NotFoundPage() {
  return (
    <div className="flex min-h-[400px] flex-col items-center justify-center gap-4 px-4 text-center">
      <H2>Page not found</H2>
      <P className="text-muted-foreground">
        Check the address, or start again from the home page.
      </P>
      <Button asChild>
        <Link href="/">Go to the home page</Link>
      </Button>
    </div>
  );
}
