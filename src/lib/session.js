export function destinationFor(auth) {
  if (!auth?.user) return null;
  if (!auth.user.emailVerified) return '/verify-email';
  if (!auth.organization) return '/plans';
  if (auth.accessMode === 'blocked') return '/suspended';
  if (!auth.organization.onboardingCompleted) return '/onboarding';
  if (auth.accessMode === 'setup' || auth.subscription?.status === 'pending_payment') return '/checkout';
  return '/dashboard';
}
