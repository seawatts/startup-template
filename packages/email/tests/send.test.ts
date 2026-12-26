import { afterAll, expect, test } from 'bun:test';
import { emailOn } from '../src/email-on';
import { InvitationEmail } from '../src/invitation-email';

// A stand-in for Resend's API, so the real client and template run.
let answer: { body: unknown; status: number } = {
  body: { id: 'sent' },
  status: 200,
};
const got: { auth: string | null; body: Record<string, unknown> }[] = [];
const resend = Bun.serve({
  async fetch(request) {
    got.push({
      auth: request.headers.get('authorization'),
      body: (await request.json()) as Record<string, unknown>,
    });
    return Response.json(answer.body, { status: answer.status });
  },
  port: 0,
});
afterAll(() => resend.stop(true));

process.env.RESEND_BASE_URL = resend.url.origin;
process.env.RESEND_API_KEY = 'stand-in';
process.env.EMAIL_FROM = 'app@example.com';
// Its client reads the address when it loads.
const { sendEmail } = await import('../src/send');

const invitation = {
  subject: 'Ada invited you to Tides',
  template: InvitationEmail({
    inviter: 'Ada <b>',
    organization: 'Tides',
    url: 'https://tides.example.com/app/invitation/inv_1',
  }),
  to: 'grace@example.com',
};

test('email is on only with a key and an address to send from', () => {
  expect(emailOn({})).toBe(false);
  expect(emailOn({ RESEND_API_KEY: 'key' })).toBe(false);
  expect(emailOn({ EMAIL_FROM: 'app@example.com' })).toBe(false);
  expect(
    emailOn({ EMAIL_FROM: 'app@example.com', RESEND_API_KEY: 'key' }),
  ).toBe(true);
});

test('an invitation goes out with its link, and names are not markup', async () => {
  await sendEmail(invitation);
  const [sent] = got;
  expect(sent?.auth).toBe('Bearer stand-in');
  expect(sent?.body.from).toBe('app@example.com');
  expect(sent?.body.to).toBe('grace@example.com');
  expect(sent?.body.html).toContain(
    'href="https://tides.example.com/app/invitation/inv_1"',
  );
  expect(sent?.body.html).not.toContain('Ada <b>');
  expect(sent?.body.text).toContain('/app/invitation/inv_1');
});

test('a refusal is an error without the address', async () => {
  answer = {
    body: {
      message: 'grace@example.com is not allowed',
      name: 'validation_error',
      statusCode: 422,
    },
    status: 422,
  };
  await expect(sendEmail(invitation)).rejects.toThrow(
    'Email was refused: validation_error',
  );
});
