import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');

function collectFiles(dir: string, exts: string[]): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

describe('Phase 1 Database SQL, Security & Brand Verification', () => {
  it('validates consolidated 23-section database_setup.sql, RLS coverage, buckets, and zero fake seeds', () => {
    const sqlPath = path.join(ROOT, 'database_setup.sql');
    expect(fs.existsSync(sqlPath)).toBe(true);

    const sql = fs.readFileSync(sqlPath, 'utf8');

    for (let i = 1; i <= 23; i++) {
      expect(sql).toMatch(new RegExp(`-- SECTION ${i}:`, 'i'));
    }

    expect(sql).not.toMatch(/\bdrop\s+table\b/i);
    expect(sql).not.toMatch(/\btruncate\b/i);
    expect(sql).not.toMatch(/cascade;/i);

    const createdTables = [...sql.matchAll(/create table if not exists public\.([a-z_]+)/gi)].map(
      (m) => m[1],
    );
    expect(createdTables.length).toBeGreaterThanOrEqual(40);

    for (const table of createdTables) {
      expect(sql).toContain(`'${table}'`);
    }
    expect(sql).toMatch(/alter table public\.%I enable row level security/i);

    expect(sql).toContain("'product-media'");
    expect(sql).toContain("'brand-assets'");
    expect(sql).toContain("'content-media'");
    expect(sql).toContain("'admin-private'");

    expect(sql).toMatch(/select\s+tablename,\s+rowsecurity\s+as\s+rls_enabled\s+from\s+pg_tables/i);
    expect(sql).not.toMatch(/\btable_name\b/i);

    expect(sql).not.toMatch(/insert into public\.products/i);
    expect(sql).not.toMatch(/insert into public\.orders/i);
    expect(sql).not.toMatch(/insert into public\.customer_profiles/i);
    expect(sql).not.toMatch(/insert into public\.tax_rates/i);
  });

  it('contains zero legacy VELORIA, ALOURE, or accented ALOURÉ brand strings in active app code', () => {
    const srcFiles = collectFiles(path.join(ROOT, 'src'), ['.ts', '.tsx', '.css']).filter(
      (f) =>
        !f.endsWith('securityAndMigrations.test.ts') &&
        !f.endsWith('storefrontSecurity.test.ts') &&
        !f.endsWith('appShell.test.tsx'),
    );
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

    expect(html).not.toMatch(/veloria/i);
    expect(html).not.toMatch(/alour[eé]/i);

    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content, `Unexpected legacy brand in ${file}`).not.toMatch(/veloria/i);
      expect(content, `Unexpected ALOURE in ${file}`).not.toMatch(/alour[eé]/i);
    }
  });

  it('never exposes server-only secret env variable names in browser code or .env.example', () => {
    const srcFiles = collectFiles(path.join(ROOT, 'src'), ['.ts', '.tsx']).filter(
      (f) => !f.endsWith('securityAndMigrations.test.ts') && !f.endsWith('staffSecurity.test.ts'),
    );
    const envExample = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
    const forbidden = [
      'VITE_SUPABASE_SERVICE_ROLE_KEY',
      'VITE_RAZORPAY_KEY_SECRET',
      'VITE_RAZORPAY_WEBHOOK_SECRET',
      'SUPABASE_SERVICE_ROLE_KEY',
    ];

    for (const key of forbidden) {
      expect(envExample).not.toContain(key);
      for (const file of srcFiles) {
        expect(fs.readFileSync(file, 'utf8')).not.toContain(key);
      }
    }
  });
});
