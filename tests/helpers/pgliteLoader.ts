import { createRequire } from 'module';

const requireFromHere = createRequire(import.meta.url);

/**
 * Loads @electric-sql/pglite from project devDependencies first,
 * falling back to legacy /tmp/v22-pgtest only if explicitly absent.
 */
export async function loadPGlite(): Promise<any> {
  const candidates = [
    '@electric-sql/pglite',
    '/tmp/v22-pgtest/node_modules/@electric-sql/pglite',
  ];

  for (const candidate of candidates) {
    try {
      const mod = await import(candidate);
      if (mod?.PGlite) return mod.PGlite;
      if (mod?.default?.PGlite) return mod.default.PGlite;
    } catch {
      try {
        const mod = requireFromHere(candidate);
        if (mod?.PGlite) return mod.PGlite;
      } catch {
        // continue
      }
    }
  }

  throw new Error(
    'Unable to load @electric-sql/pglite. Run npm install to restore devDependencies.'
  );
}
