import { afterAll, describe, expect, test } from 'bun:test';

// Who may see an invitation. Making, accepting and taking one back go through
// Better Auth with a real session: apps/web-app/e2e/organization.e2e.ts.
// Real database: TEST_POSTGRES_URL (bun db:local).
const url = process.env.TEST_POSTGRES_URL;

describe.skipIf(!url)('invitations', () => {
  if (url) process.env.POSTGRES_URL = url;
  process.env.CI ??= 'true';
  const loaded = Promise.all([
    import('@seawatts/db/auth-client').then(({ authDb }) => authDb),
    import('@seawatts/db/schema/organizations'),
    import('@seawatts/db/schema/users'),
    import('../src/caller'),
  ]);
  const suffix = Date.now().toString(36);
  const person = (name: string) => ({
    email: `invitations-${name}-${suffix}@example.com`,
    id: `user_invitations_${name}_${suffix}`,
    name,
  });
  const owner = person('owner');
  const member = person('member');
  const guest = person('guest');
  const stranger = person('stranger');
  const everyone = [owner, member, guest, stranger];
  const ours = { id: `org_invitations_${suffix}`, name: `inv-${suffix}` };
  const theirs = { id: `org_inv_other_${suffix}`, name: `inv-o-${suffix}` };
  const day = 24 * 60 * 60 * 1000;
  const invitation = (id: string, expiresIn: number) => ({
    // Written another way than the account's address, as people do.
    email: guest.email.toUpperCase(),
    expiresAt: new Date(Date.now() + expiresIn),
    id: `inv_${id}_${suffix}`,
    inviterId: owner.id,
    organizationId: ours.id,
  });
  const live = invitation('live', day);
  const ended = invitation('ended', -day);
  const canceled = {
    ...invitation('canceled', day),
    status: 'canceled' as const,
  };
  const seeded = loaded.then(
    async ([db, { Invitations, OrgMembers, Orgs }, { Users }]) => {
      await db.insert(Users).values(everyone);
      await db.insert(Orgs).values([ours, theirs]);
      await db.insert(OrgMembers).values([
        { organizationId: ours.id, role: 'owner', userId: owner.id },
        { organizationId: ours.id, role: 'member', userId: member.id },
        { organizationId: theirs.id, role: 'owner', userId: stranger.id },
      ]);
      await db.insert(Invitations).values([live, ended, canceled]);
    },
  );
  afterAll(async () => {
    const [db, { Orgs }, { Users }] = await loaded;
    const { inArray } = await import('drizzle-orm');
    await db.delete(Orgs).where(inArray(Orgs.id, [ours.id, theirs.id]));
    await db.delete(Users).where(
      inArray(
        Users.id,
        everyone.map(({ id }) => id),
      ),
    );
  });

  const as = async (user: typeof owner, orgId: string | null) => {
    await seeded;
    const [db, , , { createCaller }] = await loaded;
    return createCaller({
      apiKey: null,
      auth: { orgId, userId: user.id },
      authDb: db,
      headers: new Headers(),
      organizationId: orgId,
      session: null,
      user,
    } as never);
  };
  const codeOf = (call: Promise<unknown>) =>
    call.then(
      () => 'allowed',
      (error: { code?: string }) => error.code,
    );

  test('admins see the open ones of their own organization', async () => {
    const list = await (await as(owner, ours.id)).orgMembers.invitations();
    expect(list.map(({ id }) => id)).toEqual([live.id]);
    const other = await (
      await as(stranger, theirs.id)
    ).orgMembers.invitations();
    expect(other).toEqual([]);
  });

  test('members and outsiders see none', async () => {
    const asMember = await as(member, ours.id);
    expect(await codeOf(asMember.orgMembers.invitations())).toBe('FORBIDDEN');
    const outside = await as(stranger, ours.id);
    expect(await codeOf(outside.orgMembers.invitations())).toBe('NOT_FOUND');
  });

  test('the link works for the invited person alone, while it is open', async () => {
    const invited = (await as(guest, null)).orgMembers;
    expect(await invited.invitation({ id: live.id })).toEqual({
      inviter: owner.name,
      organization: ours.name,
      role: 'member',
    });
    for (const { id } of [ended, canceled])
      expect(await codeOf(invited.invitation({ id }))).toBe('NOT_FOUND');
    for (const user of [owner, member, stranger]) {
      const { orgMembers } = await as(user, null);
      const { id } = live;
      expect(await codeOf(orgMembers.invitation({ id }))).toBe('NOT_FOUND');
      expect(await codeOf(orgMembers.acceptInvitation({ id }))).toBe(
        'NOT_FOUND',
      );
    }
  });

  test('another organization cannot take it back', async () => {
    const { orgMembers } = await as(stranger, theirs.id);
    expect(await codeOf(orgMembers.revokeInvitation({ id: live.id }))).toBe(
      'NOT_FOUND',
    );
  });
});
