/**
 * All state-changing operations go through Postgres RPC functions so the
 * database enforces row-level locking and atomic stock moves. The `as any`
 * casts are intentional: the supabase-js generic type for `.rpc()` requires
 * the args type to exactly match the Functions map, but our hand-written
 * Database type uses `Record<string,unknown>` which the TS inference collapses
 * to `undefined`. The runtime behaviour is correct; only the static inference
 * is bypassed here.
 */

import { supabase } from '../lib/supabase';
import { parseRpcResult, type ApiResult } from './errors';
import type { TransportMode } from '../components/TransportModeSelect';

export type { ApiResult };

export async function claimUnit(
  unitId: string,
  collectionPointId: string,
  _transportMode: TransportMode,
  volunteerId: string,
  displayName: string,
): Promise<ApiResult> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('claim_unit', {
    p_unit_id: unitId,
    p_volunteer_id: volunteerId,
    p_collection_point_id: collectionPointId,
    p_display_name: displayName,
  });
  if (error) return { ok: false, errorCode: 'RPC_ERROR', message: (error as Error).message };
  return parseRpcResult(data);
}

export async function pickUpUnit(unitId: string, callerId: string): Promise<ApiResult> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('pick_up_unit', {
    p_unit_id: unitId,
    p_caller_id: callerId,
  });
  if (error) return { ok: false, errorCode: 'RPC_ERROR', message: (error as Error).message };
  return parseRpcResult(data);
}

export async function deliverUnit(unitId: string, callerId: string): Promise<ApiResult> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('deliver_unit', {
    p_unit_id: unitId,
    p_caller_id: callerId,
  });
  if (error) return { ok: false, errorCode: 'RPC_ERROR', message: (error as Error).message };
  return parseRpcResult(data);
}

export async function releaseExpiredClaims(): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabase as any).rpc('release_expired_claims', {});
}

export async function editNeed(
  unitIds: string[],
  operation: 'CANCEL' | 'REDUCE_TO_UNITS',
  callerId: string,
  keepUnitIds: string[] = [],
  reason = '',
): Promise<ApiResult> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('edit_need', {
    p_unit_ids: unitIds,
    p_caller_id: callerId,
    p_operation: operation,
    p_keep_unit_ids: keepUnitIds,
    p_reason: reason,
  });
  if (error) return { ok: false, errorCode: 'RPC_ERROR', message: (error as Error).message };
  return parseRpcResult(data);
}

