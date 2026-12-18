export async function register() {
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.NODE_ENV === 'production' &&
    process.env.NEXT_PHASE !== 'phase-production-build' &&
    !process.env.VITEST
  ) {
    const { validateProductionEnv, getProductionEnvWarnings } = await import('@/lib/env');
    const result = validateProductionEnv();
    if (!result.ok) {
      const msg = `CRITICAL: Missing or placeholder production environment variables: ${result.missingOrInvalid.join(', ')}`;
      console.error(JSON.stringify({ ts: new Date().toISOString(), level: 'error', code: 'ENV_VALIDATION_FAILED', fields: result.missingOrInvalid }));
      if (process.env.VERCEL === '1') {
        throw new Error(msg);
      }
    }
    for (const warning of getProductionEnvWarnings()) {
      console.warn(
        JSON.stringify({
          ts: new Date().toISOString(),
          level: 'warn',
          code: 'ENV_NOTIFY_UNSET',
          message: warning,
        })
      );
    }
  }
}
