// Procedures an API key cannot call, each with the reason. A new procedure
// goes in the public catalog (@seawatts/api-contracts/operations) or here; the test fails until it is in one of them.
export const sessionOnly: Record<string, string> = {
  'apiKeys.all': 'A key must not read other keys.',
  'apiKeys.allWithLastUsage': 'A key must not read other keys.',
  'apiKeys.byId': 'A key must not read other keys.',
  'apiKeys.create': 'A key must not mint keys.',
  'apiKeys.delete': 'A key must not revoke other keys.',
  'apiKeys.toggleActive': 'A key must not change other keys.',
  'apiKeys.update': 'A key must not change other keys.',
  'apiKeys.updateLastUsed': 'Recorded by the API itself on every call.',
  'apiKeyUsage.all':
    'The app screen; `apiKeyUsage.recent` is the bounded read.',
  'apiKeyUsage.byApiKeyId': 'Covered by `apiKeyUsage.recent` with `apiKeyId`.',
  'apiKeyUsage.byId': 'The app screen; not useful without a list id.',
  'apiKeyUsage.byType': 'Covered by `apiKeyUsage.recent` with `type`.',
  'apiKeyUsage.create': 'Recorded by the API itself on every call.',
  'apiKeyUsage.delete': 'Usage records are an audit trail.',
  'auth.createAuthCode': 'Part of signing a device in.',
  'auth.eventsPerson': "The app's own pages ask it before they send events.",
  'auth.exchangeAuthCode': 'Part of signing a device in.',
  'auth.signInMethods': 'The sign-in screens ask which buttons to show.',
  'auth.syncFromProduction': 'Development helper for the mobile app.',
  'auth.verifySessionToken': 'Part of signing a device in.',
  'billing.access':
    "The app's plan guards; `billing.getSubscriptionStatus` is the key's read.",
  'billing.cancelSubscription': 'A billing decision a signed-in person makes.',
  'billing.createBillingPortalSession': 'Opens a browser page for a person.',
  'billing.createCheckoutSession': 'Opens a browser page for a person.',
  'billing.getBillingDetails': 'Payment details stay in the signed-in app.',
  'billing.getInvoices': 'Payment details stay in the signed-in app.',
  'billing.getSubscriptionDetails':
    'Payment details stay in the signed-in app.',
  'billing.getUsageInfo': 'Payment details stay in the signed-in app.',
  'billing.reactivateSubscription':
    'A billing decision a signed-in person makes.',
  'connectedApps.allow':
    'A person lets an AI app in on the consent page; a key must not.',
  'connectedApps.read': 'Part of the consent page.',
  'operator.access': 'The app asks whether to show the Internal link.',
  'operator.organization': 'Staff only, across customers; never by API key.',
  'operator.organizations': 'Staff only, across customers; never by API key.',
  'operator.overview': 'Staff only, across customers; never by API key.',
  'org.checkNameAvailability': 'A form helper for the app.',
  'org.delete': 'Deleting an organization is done by its owner, signed in.',
  'org.upsert': 'Creating an organization starts from a signed-in person.',
  'orgMembers.acceptInvitation': 'A person joins themselves, signed in.',
  'orgMembers.invitation': 'Read by the person who was invited, signed in.',
  'orgMembers.invitations': "Holds the invited people's addresses.",
  'orgMembers.invite':
    "Better Auth's invitation API reads the signed-in session itself.",
  'orgMembers.leave': 'A person leaves an organization themselves, signed in.',
  'orgMembers.remove':
    "Better Auth's member API reads the signed-in session itself.",
  'orgMembers.revokeInvitation':
    'Goes through Better Auth, which reads the signed-in session.',
  'orgMembers.updateRole':
    "Better Auth's member API reads the signed-in session itself.",
  'user.delete': 'Deleting an account is done by its owner, signed in.',
};
