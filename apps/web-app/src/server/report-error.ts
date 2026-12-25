import { reportServerError } from '@seawatts/analytics/errors';

/**
 * The part of an address that names the code behind it, and nothing a
 * person typed or an id: `/api/rpc/links/list` is `api.rpc.links.list`,
 * `/s/launch` is `s`, `/app/internal/org_1` is `app.internal`.
 */
export function areaOf(pathname = '') {
  const parts = pathname.split('/').filter(Boolean);
  const depth = parts[0] === 'api' ? (parts[1] === 'rpc' ? 4 : 2) : 1;
  const known = parts[0] === 'app' ? 2 : depth;
  const area = parts
    .slice(0, known)
    .map((part) => part.replace(/[^\w.-]+/g, ''))
    .join('.');
  return `request.${area || 'root'}`.slice(0, 64);
}

/** A client that went away, or an answer such as 404, is not our failure. */
const expected = (error: unknown) => {
  const { name, status } = (error ?? {}) as { name?: string; status?: number };
  return name === 'AbortError' || (!!status && status < 500);
};

export const reportRequestError = async (error: unknown, pathname?: string) => {
  if (expected(error)) return;
  await reportServerError(error, {
    area: areaOf(pathname),
    code: 'REQUEST_FAILED',
  });
};

/** A page whose loader failed: grouped by its route, never its address. */
export const reportPageError = async (error: unknown, routeId: string) => {
  if (expected(error)) return;
  const route = routeId.replace(/[^\w-]+/g, '.').replace(/^\.|\.$/g, '');
  await reportServerError(error, {
    area: `page.${route || 'root'}`.slice(0, 64),
    code: 'PAGE_FAILED',
  });
};
