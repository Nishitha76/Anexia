import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');

describe('Phase 2 Storefront SQL Migration & Security Boundary Verification', () => {
  it('enforces additive Phase 2 RLS, customer ownership, non-exposure of admin notes, and server-side review verification', () => {
    const sqlPath = path.join(ROOT, 'supabase/migrations/202612040001_phase2_storefront.sql');
    expect(fs.existsSync(sqlPath)).toBe(true);

    const sql = fs.readFileSync(sqlPath, 'utf8');

    expect(sql).not.toMatch(/\bdrop\s+table\b/i);
    expect(sql).not.toMatch(/\btruncate\b/i);
    expect(sql).not.toMatch(/cascade;/i);

    for (const tbl of ['carts', 'cart_items', 'wishlists']) {
      expect(sql).toContain(`create table if not exists public.${tbl}`);
      expect(sql).toContain(`alter table public.${tbl} enable row level security`);
    }

    expect(sql).toMatch(/auth_user_id\s*=\s*auth\.uid\(\)/i);
    expect(sql).toMatch(/current_customer_profile_id\(\)/i);
    expect(sql).toMatch(/create or replace function public\.place_storefront_order/i);
    expect(sql).toMatch(/for update/i);
    expect(sql).toMatch(/sale_allocation/i);
    expect(sql).toMatch(/pending_confirmation.*not_integrated.*unfulfilled/is);
    expect(sql).toMatch(/create or replace function public\.submit_storefront_review/i);
    expect(sql).toMatch(/o\.order_status\s*=\s*'delivered'/i);

    // Ensure customer order detail/list RPCs never select internal admin_notes
    const orderDetailFn = sql.slice(
      sql.indexOf('create or replace function public.get_customer_order_detail'),
    );
    expect(orderDetailFn).not.toMatch(/admin_notes/i);
  });

  it('prevents legacy demo store, paise leaks, or payment gateway secrets in storefront files', () => {
    const sfDir = path.join(ROOT, 'src/features/storefront');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) files.push(full);
      }
    };
    walk(sfDir);
    files.push(path.join(ROOT, 'src/services/storefrontService.ts'));
    files.push(path.join(ROOT, 'src/services/customerAccountService.ts'));

    for (const f of files) {
      const text = fs.readFileSync(f, 'utf8');
      expect(text, f).not.toContain('adminDemoStore');
      expect(text, f).not.toContain('formatPaiseInr');
      expect(text, f).not.toMatch(/RAZORPAY_KEY_SECRET|RAZORPAY_WEBHOOK_SECRET|SERVICE_ROLE/i);
      expect(text, f).not.toMatch(/veloria/i);
    }
  });
});
