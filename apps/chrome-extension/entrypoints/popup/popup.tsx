import { createSdk, SdkError } from '@seawatts/sdk/client';
import { Button } from '@seawatts/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@seawatts/ui/card';
import { Skeleton } from '@seawatts/ui/skeleton';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { browser } from 'wxt/browser';
import { authedFetch, SignedOut, signedIn, signIn, signOut } from '~/src/auth';
import { chromeDeps } from '~/src/chrome';

type State =
  | { kind: 'loading' }
  | { kind: 'signed-out'; problem?: string }
  | { kind: 'ready'; title: string; url: string | null }
  | { kind: 'making'; title: string; url: string }
  | { kind: 'made'; short: string; title: string; url: string }
  | { kind: 'failed'; problem: string; title: string; url: string | null };

/** The open tab's address, when it is a web page a link can point to. */
async function currentPage() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url && /^https?:/.test(tab.url) ? tab.url : null;
  return { title: tab?.title ?? '', url };
}

export function Popup() {
  const deps = useMemo(chromeDeps, []);
  const sdk = useMemo(
    () =>
      createSdk({
        // The token comes from authedFetch, renewed as it ends.
        apiKey: '',
        baseUrl: deps.appUrl,
        // typeof fetch carries Bun's preconnect in these types; a call is all
        // the SDK uses.
        fetch: authedFetch(deps) as typeof fetch,
      }),
    [deps],
  );
  const [state, setState] = useState<State>({ kind: 'loading' });

  const load = useCallback(async () => {
    if (!(await signedIn(deps))) return setState({ kind: 'signed-out' });
    setState({ kind: 'ready', ...(await currentPage()) });
  }, [deps]);
  useEffect(() => {
    void load();
  }, [load]);

  const start = async () => {
    try {
      if (await signIn(deps)) await load();
    } catch (error) {
      setState({
        kind: 'signed-out',
        problem: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const make = async (title: string, url: string) => {
    setState({ kind: 'making', title, url });
    try {
      const link = await sdk.links.create({ redirectUrl: url });
      const short = `${deps.appUrl.replace(/\/$/, '')}/s/${link.code}`;
      await navigator.clipboard.writeText(short).catch(() => undefined);
      setState({ kind: 'made', short, title, url });
    } catch (error) {
      if (error instanceof SignedOut) return setState({ kind: 'signed-out' });
      setState({
        kind: 'failed',
        problem:
          error instanceof SdkError || error instanceof Error
            ? error.message
            : 'The link could not be made.',
        title,
        url,
      });
    }
  };

  const leave = async () => {
    await signOut(deps);
    setState({ kind: 'signed-out' });
  };

  return (
    <main className="w-[360px] bg-background p-3 text-foreground">
      <Card className="gap-4 py-4">
        <CardHeader className="px-4">
          <CardTitle>
            <h1 className="text-base">Make a short link</h1>
          </CardTitle>
          <CardDescription>
            {state.kind === 'signed-out'
              ? 'Sign in once, then turn any page into a short link in one click.'
              : state.kind === 'made'
                ? 'Your short link is on the clipboard.'
                : 'Turn this page into a short link, copied for you.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 px-4">
          {state.kind === 'loading' && <Skeleton className="h-10 w-full" />}
          {'url' in state && (
            <div className="min-w-0 rounded-md bg-muted px-3 py-2">
              <p className="truncate font-medium text-sm">
                {state.title || 'This page'}
              </p>
              <p className="truncate text-muted-foreground text-xs">
                {state.url ?? 'This tab has no web address to link to.'}
              </p>
            </div>
          )}
          {state.kind === 'made' && (
            <p className="text-sm" role="status">
              Copied <span className="font-medium">{state.short}</span>
            </p>
          )}
          {(state.kind === 'failed' ||
            (state.kind === 'signed-out' && state.problem)) && (
            <p className="text-destructive text-sm" role="alert">
              {state.problem}
            </p>
          )}
        </CardContent>
        <CardFooter className="flex items-center justify-between gap-3 px-4">
          {state.kind === 'signed-out' && (
            <Button className="w-full" onClick={start}>
              Sign in
            </Button>
          )}
          {(state.kind === 'ready' ||
            state.kind === 'failed' ||
            state.kind === 'making') && (
            <>
              <button
                className="text-muted-foreground text-sm underline-offset-4 hover:underline"
                onClick={leave}
                type="button"
              >
                Sign out
              </button>
              <Button
                disabled={!state.url || state.kind === 'making'}
                onClick={() => state.url && make(state.title, state.url)}
              >
                {state.kind === 'making' ? 'Making…' : 'Make short link'}
              </Button>
            </>
          )}
          {state.kind === 'made' && (
            <>
              <button
                className="text-muted-foreground text-sm underline-offset-4 hover:underline"
                onClick={leave}
                type="button"
              >
                Sign out
              </button>
              <Button
                onClick={() => navigator.clipboard.writeText(state.short)}
                variant="secondary"
              >
                Copy again
              </Button>
            </>
          )}
        </CardFooter>
      </Card>
    </main>
  );
}
