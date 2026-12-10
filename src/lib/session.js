export function destinationFor(auth, { allowPendingDashboard = false } = {}) {
  if (!auth?.user) return null;
  if (!auth.user.emailVerified) return '/verify-email';
  if (!auth.organization) return '/plans';
  if (auth.accessMode === 'blocked') return '/suspended';
  if (!auth.organization.onboardingCompleted) return '/onboarding';
  // Checkout is the next step after sign-in. The dashboard stays reachable so a
  // pending workspace can still open its plan-specific view.
  if (!allowPendingDashboard && (auth.accessMode === 'setup' || auth.subscription?.status === 'pending_payment')) {
    return '/checkout';
  }
  return '/dashboard';
}
