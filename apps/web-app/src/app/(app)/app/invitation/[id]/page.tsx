import { Invitation } from './_components/invitation';

// Where an invitation's link leads. Someone signed out signs in first and
// comes back here (proxy.ts); the card reads the invitation through oRPC.
export default async function InvitationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <Invitation id={id} />;
}
