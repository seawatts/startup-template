'use client';

import { createContext, type ReactNode, useContext } from 'react';
import type {
  EntitlementKey,
  EntitlementsRecord,
  SubscriptionInfo,
} from './entitlement-types';

interface StripeContextType {
  subscriptionInfo: SubscriptionInfo;
  entitlements: EntitlementsRecord;
  loading: boolean;
  payments: boolean;
  checkEntitlement: (entitlement: EntitlementKey) => boolean;
}

export const noSubscription: SubscriptionInfo = {
  customerId: null,
  hasAny: false,
  isActive: false,
  isCanceled: false,
  isPaid: false,
  isPastDue: false,
  isTrialing: false,
  status: null,
};

export const StripeContext = createContext<StripeContextType | undefined>(
  undefined,
);

// Holds what the app already read; it fetches nothing itself. The app reads
// `billing.access` (an oRPC GET) with React Query and passes the answer in,
// so this package stays free of server code and of the API client.
export function StripeProvider({
  children,
  entitlements,
  loading,
  payments,
  subscriptionInfo,
}: {
  children: ReactNode;
  entitlements?: EntitlementsRecord;
  loading: boolean;
  payments?: boolean;
  subscriptionInfo?: SubscriptionInfo;
}) {
  const granted = entitlements ?? ({} as EntitlementsRecord);
  return (
    <StripeContext.Provider
      value={{
        checkEntitlement: (entitlement) => granted[entitlement] || false,
        entitlements: granted,
        loading,
        payments: payments ?? false,
        subscriptionInfo: subscriptionInfo ?? noSubscription,
      }}
    >
      {children}
    </StripeContext.Provider>
  );
}

export function useStripe() {
  const context = useContext(StripeContext);
  if (context === undefined) {
    throw new Error('useStripe must be used within a StripeProvider');
  }
  return context;
}

// Whether this app takes payments at all. False until the answer is in, so
// nothing about plans shows and then goes away in an app without them.
export function usePaymentsOn(): boolean {
  return useContext(StripeContext)?.payments ?? false;
}
