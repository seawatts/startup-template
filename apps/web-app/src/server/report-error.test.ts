import { afterEach, expect, it } from 'bun:test';
import { type SentError, sendServerErrorsTo } from '@seawatts/analytics/errors';
import { areaOf, reportPageError, reportRequestError } from './report-error';

const sent: SentError[] = [];
const collect = () => sendServerErrorsTo((error) => void sent.push(error));

afterEach(() => {
  sendServerErrorsTo(null);
  sent.length = 0;
});

it('names the code behind an address and nothing a person typed', () => {
  expect(areaOf('/api/rpc/links/list')).toBe('request.api.rpc.links.list');
  expect(areaOf('/api/v1/links.list')).toBe('request.api.v1');
  expect(areaOf('/s/our-secret-launch')).toBe('request.s');
  expect(areaOf('/app/internal/org_123')).toBe('request.app.internal');
  expect(areaOf('/')).toBe('request.root');
});

it('reports a failed page by its route', async () => {
  collect();
  await reportPageError(new Error('broken'), '/app/internal/$id');
  expect(sent[0]?.properties).toMatchObject({
    area: 'page.app.internal.id',
    code: 'PAGE_FAILED',
  });
});

it('leaves out answers below 500 and clients that went away', async () => {
  collect();
  await reportRequestError(Object.assign(new Error('no'), { status: 404 }));
  await reportRequestError(new DOMException('gone', 'AbortError'));
  expect(sent).toEqual([]);
});
