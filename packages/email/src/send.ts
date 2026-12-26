import { render } from '@react-email/render';
import type { ReactElement } from 'react';
import { Resend } from 'resend';

// Sends one email, or throws. Ask `emailOn()` first. The error names what
// Resend objected to and never the person's address.
export async function sendEmail({
  subject,
  template,
  to,
}: {
  subject: string;
  template: ReactElement;
  to: string;
}): Promise<void> {
  const { EMAIL_FROM, EMAIL_REPLY_TO, RESEND_API_KEY } = process.env;
  if (!RESEND_API_KEY || !EMAIL_FROM)
    throw new Error('RESEND_API_KEY and EMAIL_FROM are needed to send email.');
  const { error } = await new Resend(RESEND_API_KEY).emails.send({
    from: EMAIL_FROM,
    html: await render(template),
    replyTo: EMAIL_REPLY_TO,
    subject,
    text: await render(template, { plainText: true }),
    to,
  });
  if (error) throw new Error(`Email was refused: ${error.name}`);
}
