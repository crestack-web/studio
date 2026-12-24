'use client';

import { getSupabase } from '@/lib/supabase';

export type PosTerminal = {
  id: string;
  terminal_serial: string;
  label: string | null;
  store_label: string | null;
  active: boolean;
};

export type PosConnectionStatus = {
  connected: boolean;
  connection: {
    id: string;
    provider_business_id: string | null;
    provider_business_name: string | null;
    amount_unit: string;
    status: string;
    last_verified_at: string | null;
    last_webhook_at: string | null;
  } | null;
  terminals: PosTerminal[];
  webhookUrl: string;
  encryptionConfigured: boolean;
};

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function posFetch<T = any>(
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(path, {
    method: init.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(await authHeaders()),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}

export function getPosStatus(businessId: string) {
  return posFetch<PosConnectionStatus>(
    `/api/integrations/moniepoint/connect?businessId=${encodeURIComponent(businessId)}`
  );
}
