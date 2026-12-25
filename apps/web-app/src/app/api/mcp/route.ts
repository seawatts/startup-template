import { handleMcp } from '@seawatts/api/http/mcp-endpoint';
import { productName } from '@seawatts/api/http/product';
import { after } from 'next/server';

const handler = (request: Request) =>
  handleMcp(request, { later: after, productName });

export { handler as GET, handler as POST };
