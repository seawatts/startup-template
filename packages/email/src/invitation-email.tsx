import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Text,
} from '@react-email/components';

export function InvitationEmail({
  inviter,
  organization,
  url,
}: {
  inviter: string;
  organization: string;
  url: string;
}) {
  const title = `${inviter} invited you to ${organization}`;
  return (
    <Html lang="en">
      <Head />
      <Preview>{title}</Preview>
      <Body style={{ backgroundColor: '#ffffff', fontFamily: 'sans-serif' }}>
        <Container style={{ padding: '32px 24px' }}>
          <Heading as="h1" style={{ color: '#18181b', fontSize: '20px' }}>
            {title}
          </Heading>
          <Text style={{ color: '#3f3f46', fontSize: '16px' }}>
            Sign in with this email address to join. The invitation lasts 7
            days.
          </Text>
          <Button
            href={url}
            style={{
              backgroundColor: '#18181b',
              borderRadius: '6px',
              color: '#ffffff',
              fontSize: '16px',
              padding: '12px 20px',
            }}
          >
            Open the invitation
          </Button>
          <Text style={{ color: '#71717a', fontSize: '14px' }}>
            Not expecting this? You can ignore it.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
