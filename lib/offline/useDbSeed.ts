'use client';

/**
 * useDbSeed.ts
 *
 * Seeds the local Dexie IndexedDB from the API on the first online boot.
 *
 * SEEDING RULES:
 *   - Only seeds when online.
 *   - Skips seeding if data was seeded within the last 30 minutes.
 *   - Runs silently in the background — does NOT block the UI.
 *   - Uses bulk insert (Dexie bulkPut) for maximum performance.
 *   - Tracks seed state in the `seed_meta` table.
 *
 * WHAT IS SEEDED:
 *   - cached_menu     → Full menu catalog (serves offline POS grid)
 *   - cached_tables   → Full table list (serves offline seating grid)
 *   - cached_customers→ First page of customers (serves offline customer lookup)
 *
 * WHEN THIS HOOK RUNS:
 *   Mounted inside the canteenPOS layout. Triggers automatically when
 *   the POS app boots online. Re-seeds if data is older than 30 minutes.
 *
 * USAGE:
 *   // In canteenPOS/layout.tsx
 *   useDbSeed(); // No arguments needed
 */

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getActiveClient } from '@/lib/apiClient';
import { db, getSeedAge, markSeeded } from '@/lib/offline/db';
import { QUERY_KEYS } from '@/lib/api/queryKeys';
import { getKampalaTodayString } from '@/lib/dateUtils';
import type { ApiResponse, CanteenMenuItem, CanteenTable, PaginatedResult, CanteenCustomer } from '@/lib/api/canteen.types';

// Re-seed if cached data is older than 5 minutes (also force-seeded on fresh login & reconnect)
const SEED_TTL_MINUTES = 5;

export function useDbSeed(isLoggedIn?: boolean) {
  const queryClient = useQueryClient();
  const isSeeding = useRef(false); // prevent overlapping seeds
  const hasSeededForSession = useRef(false);

  const runSeed = async (force = false) => {
    if (typeof window === 'undefined' || !navigator.onLine) return;
    if (isSeeding.current) return;

    // Guard: Only seed database if canteen staff OR admin is authenticated
    const token =
      localStorage.getItem('canteen_staff_access_token') ||
      localStorage.getItem('admin_access_token');
    if (!token) {
      hasSeededForSession.current = false;
      return;
    }

    isSeeding.current = true;
    try {
      await seedDatabase(queryClient, force);
      hasSeededForSession.current = true;
    } finally {
      isSeeding.current = false;
    }
  };

  // Run on boot AND immediately whenever a user logs in on a new computer
  useEffect(() => {
    if (isLoggedIn === false) {
      hasSeededForSession.current = false;
      return;
    }
    const force = isLoggedIn === true && !hasSeededForSession.current;
    runSeed(force);
  }, [isLoggedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  // Also force re-seed whenever the device comes back online
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      runSeed(true);
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

// ─── Core Seed Logic ──────────────────────────────────────────────────────────

async function seedDatabase(
  queryClient: ReturnType<typeof useQueryClient>,
  force = false,
) {
  try {
    await Promise.all([
      seedMenu(queryClient, force),
      seedTables(queryClient, force),
      seedCustomers(force),
      seedTodayReport(queryClient, force),
    ]);
  } catch (err) {
    // Seeding failure is non-fatal — app still works with API when online
    console.warn('[DbSeed] Background seed failed (non-fatal):', err);
  }
}

// ─── Seed Menu ────────────────────────────────────────────────────────────────

async function seedMenu(
  queryClient: ReturnType<typeof useQueryClient>,
  force = false,
) {
  if (!force) {
    const ageMinutes = await getSeedAge('menu');
    if (ageMinutes < SEED_TTL_MINUTES) {
      return;
    }
  }

  const client = getActiveClient();
  const { data } = await client.get<ApiResponse<CanteenMenuItem[]>>(
    '/canteen/menu',
  );
  const items = data.data;

  // Replace cache atomically so deleted menu items are removed from IndexedDB too
  await db.transaction('rw', db.cached_menu, db.seed_meta, async () => {
    await db.cached_menu.clear();
    if (items.length > 0) {
      await db.cached_menu.bulkPut(items);
    }
    await markSeeded('menu', items.length);
  });

  // Refresh ALL menu query variants (including { channel: 'canteen' })
  queryClient.setQueryData(QUERY_KEYS.menu(), items);
  queryClient.invalidateQueries({ queryKey: QUERY_KEYS.menu() });

  console.info(`[DbSeed] Synced ${items.length} menu items into IndexedDB.`);
}

// ─── Seed Tables ──────────────────────────────────────────────────────────────

async function seedTables(
  queryClient: ReturnType<typeof useQueryClient>,
  force = false,
) {
  if (!force) {
    const ageMinutes = await getSeedAge('tables');
    if (ageMinutes < SEED_TTL_MINUTES) {
      return;
    }
  }

  const client = getActiveClient();
  const { data } = await client.get<ApiResponse<CanteenTable[]>>(
    '/canteen/tables',
  );
  const tables = data.data;

  // Replace cache atomically so deleted tables are removed from IndexedDB too
  await db.transaction('rw', db.cached_tables, db.seed_meta, async () => {
    await db.cached_tables.clear();
    if (tables.length > 0) {
      await db.cached_tables.bulkPut(tables);
    }
    await markSeeded('tables', tables.length);
  });

  queryClient.setQueryData(QUERY_KEYS.tables(), tables);
  queryClient.invalidateQueries({ queryKey: QUERY_KEYS.tables() });

  console.info(`[DbSeed] Synced ${tables.length} tables into IndexedDB.`);
}

// ─── Seed Customers ───────────────────────────────────────────────────────────

async function seedCustomers(force = false) {
  if (!force) {
    const ageMinutes = await getSeedAge('customers');
    if (ageMinutes < SEED_TTL_MINUTES) {
      return;
    }
  }

  const client = getActiveClient();
  // Seed up to 200 customers — keep IndexedDB lean
  const { data } = await client.get<{
    success: boolean;
    message: string;
    data: CanteenCustomer[];
  }>(
    '/canteen/customers',
    { params: { page: 1, limit: 200 } },
  );
  const customers = data.data;

  await db.transaction('rw', db.cached_customers, db.seed_meta, async () => {
    await db.cached_customers.clear();
    if (customers.length > 0) {
      await db.cached_customers.bulkPut(customers);
    }
    await markSeeded('customers', customers.length);
  });

  console.info(`[DbSeed] Synced ${customers.length} customers into IndexedDB.`);
}

// ─── Seed Today's Sales Report (Manager / Admin only) ────────────────────────

async function seedTodayReport(
  queryClient: ReturnType<typeof useQueryClient>,
  force = false,
) {
  if (typeof window === 'undefined') return;
  const role = localStorage.getItem('canteen_role');
  const isAdmin = !!localStorage.getItem('admin_access_token');
  if (!isAdmin && role !== 'manager') return;

  if (!force) {
    const ageMinutes = await getSeedAge('today_report');
    if (ageMinutes < SEED_TTL_MINUTES) return;
  }

  try {
    const todayStr = getKampalaTodayString();
    const client = getActiveClient();
    const { data } = await client.get<ApiResponse<any>>(
      '/canteen/reports/summary',
      { params: { startDate: todayStr, endDate: todayStr } },
    );

    localStorage.setItem(`canteen_cached_report_${todayStr}_${todayStr}`, JSON.stringify(data.data));
    await markSeeded('today_report', data.data?.orders?.length ?? 0);
    queryClient.setQueryData(QUERY_KEYS.salesReport(todayStr, todayStr), data.data);
  } catch {
    // Non-fatal — report page will retry when opened
  }
}
