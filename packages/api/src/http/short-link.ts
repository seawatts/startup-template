import { ShortUrls } from '@seawatts/db/schema/short-urls';
import { tenantOf } from '@seawatts/db/tenant-lookup';
import { inTenant } from '@seawatts/db/transaction';
import { and, eq, gt, isNull, or } from 'drizzle-orm';

// A short link (`/s/<code>`, `/api/s/<code>`), the same on every host.
export async function handleShortLink(code: string): Promise<Response> {
  const params = { code };
  // A public link: the organization is found first, then the row is read
  // inside it like any other tenant row.
  const organizationId = await tenantOf('short_url', params.code);
  const shortUrl = organizationId
    ? await inTenant(organizationId, (tx) =>
        tx
          .select()
          .from(ShortUrls)
          .where(
            and(
              eq(ShortUrls.code, params.code),
              eq(ShortUrls.organizationId, organizationId),
              // A link turned off, or past its expiry, answers 404.
              eq(ShortUrls.isActive, true),
              or(
                isNull(ShortUrls.expiresAt),
                gt(ShortUrls.expiresAt, new Date()),
              ),
            ),
          )
          .limit(1)
          .then((rows) => rows[0]),
      )
    : undefined;

  if (!shortUrl) {
    return new Response('Not found', { status: 404 });
  }

  return Response.redirect(shortUrl.redirectUrl, 307);
}
