export function destinationFor(auth, { allowPendingDashboard = false } = {}) {
  if (!auth?.user) return null;
  if (!auth.user.emailVerified) return '/verify-email';
  if (!auth.organization) return '/plans';
  if (auth.accessMode === 'blocked') return '/suspended';
  if (!auth.organization.onboardingCompleted) return '/onboarding';
  // Unpaid paid-plan signups go to checkout before using the workspace.
  // The dashboard remains directly reachable via allowPendingDashboard.
  if (!allowPendingDashboard && (auth.accessMode === 'setup' || auth.subscription?.status === 'pending_payment')) {
    return '/checkout';
  }
  return '/dashboard';
}
