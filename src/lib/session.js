export function destinationFor(auth, { allowPendingDashboard = false } = {}) {
  if (!auth?.user) return null;
  if (!auth.user.emailVerified) return '/verify-email';
  if (!auth.organization) return '/plans';
  if (auth.accessMode === 'blocked') return '/suspended';
  if (!auth.organization.onboardingCompleted) return '/onboarding';
  // All Business features are currently unlocked on every registered workspace,
  // so signed-in users go straight to the dashboard while /checkout remains open.
  return '/dashboard';
}
