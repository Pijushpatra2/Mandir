'use client';

/**
 * useMenu.ts
 *
 * Strategy: ONCE — called once on POS app boot. Cached 30 minutes.
 * Tab switching, reconnect, and page reloads do NOT trigger a refetch.
 *
 * Hooks:
 *   useMenu()         → GET /canteen/menu  (full list, all categories)
 *   useAddMenuItem()  → POST /canteen/menu  (manager only)
 *   useEditMenuItem() → PATCH /canteen/menu/:id
 *   useDeleteMenuItem() → DELETE /canteen/menu/:id
 *
 * Cache invalidation:
 *   Any mutation (add/edit/delete) invalidates ONLY the ['menu'] key.
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getActiveClient } from '@/lib/apiClient';
import { QUERY_KEYS } from '@/lib/api/queryKeys';
import type { ApiResponse, CanteenMenuItem, MenuCategory, MenuVariety } from '@/lib/api/canteen.types';

// ─── Fetch All Menu Items ─────────────────────────────────────────────────────

/**
 * useMenu
 *
 * @example
 * const { data: menu = [], isLoading } = useMenu();
 */
export function useMenu(
  filters?: { category?: MenuCategory; variety?: MenuVariety; available?: 0 | 1; channel?: 'canteen' | 'e-com' | 'both' },
  options?: { enabled?: boolean }
) {
  return useQuery({
    queryKey: QUERY_KEYS.menu(filters),
    queryFn: async (): Promise<CanteenMenuItem[]> => {
      const client = getActiveClient();
      const { data } = await client.get<ApiResponse<CanteenMenuItem[]>>(
        '/canteen/menu',
        { params: filters },
      );
      return data.data;
    },

    // Fresh for 5 minutes; automatically refreshes on reconnect so menu edits sync across devices
    staleTime: 5 * 60 * 1000,
    gcTime:    60 * 60 * 1000,

    // Avoid excessive refetches on tab switch
    refetchOnWindowFocus: false,

    // Refresh menu when internet reconnects so changes made on other terminals appear
    refetchOnReconnect: true,

    // Only retry once — if server is down, don't hammer it
    retry: 1,

    ...options,
  });
}

// ─── Add Menu Item ────────────────────────────────────────────────────────────

interface AddMenuItemPayload {
  name: string;
  price: number;
  category: MenuCategory;
  variety: MenuVariety;
  description?: string;
  image_url?: string;
  available?: boolean;
  sort_order?: number;
  channel?: 'canteen' | 'e-com' | 'both';
}

/**
 * useAddMenuItem
 *
 * Strategy: ON-ACT — fires only on manager form submit.
 * After success: invalidates ['menu'] cache so the grid refreshes once.
 */
export function useAddMenuItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: AddMenuItemPayload) => {
      const client = getActiveClient();
      const { data } = await client.post<ApiResponse<CanteenMenuItem>>(
        '/canteen/menu',
        payload,
      );
      return data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.menu() });
    },
  });
}

// ─── Edit Menu Item ───────────────────────────────────────────────────────────

interface EditMenuItemPayload {
  id: string;
  updates: Partial<AddMenuItemPayload>;
}

/**
 * useEditMenuItem
 *
 * After success: invalidates ['menu'] cache.
 */
export function useEditMenuItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, updates }: EditMenuItemPayload) => {
      const client = getActiveClient();
      const { data } = await client.patch<ApiResponse<CanteenMenuItem>>(
        `/canteen/menu/${id}`,
        updates,
      );
      return data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.menu() });
    },
  });
}

// ─── Delete Menu Item ─────────────────────────────────────────────────────────

/**
 * useDeleteMenuItem
 *
 * Smart-delete: the backend will hard-delete if the item has no order
 * history, or soft-delete (hide from POS) if it does.
 *
 * Returns `{ id, mode }` where mode is 'hard' | 'soft'.
 * After success: invalidates ['menu'] cache.
 */
export function useDeleteMenuItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const client = getActiveClient();
      const { data } = await client.delete<ApiResponse<{ id: string; mode: 'hard' | 'soft' }>>(
        `/canteen/menu/${id}`,
      );
      return data.data; // { id, mode }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.menu() });
    },
  });
}

export function useBulkDeleteMenuItems() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const client = getActiveClient();
      const { data } = await client.post<ApiResponse<null>>(
        '/canteen/menu/bulk-delete',
        { ids },
      );
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.menu() });
    },
  });
}
