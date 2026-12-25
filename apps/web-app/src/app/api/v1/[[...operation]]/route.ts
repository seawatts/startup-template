import { productName } from '@seawatts/api/http/product';
import { handlePublicApi } from '@seawatts/api/http/public-api';
import { after } from 'next/server';

// The public API (packages/api http/public-api.ts).
const handler = (request: Request) =>
  handlePublicApi(request, { later: after, productName });

export { handler as GET, handler as POST };
