import { handleShortLink } from '@seawatts/api/http/short-link';

export async function GET(
  _request: Request,
  props: { params: Promise<{ code: string }> },
) {
  return handleShortLink((await props.params).code);
}
