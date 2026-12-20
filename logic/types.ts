import type { ItemType } from './caps';

export type UnitStatus = 'OPEN' | 'CLAIMED' | 'PICKED_UP' | 'DELIVERED' | 'CANCELLED';
export const UNIT_STATUSES: readonly UnitStatus[] = ['OPEN', 'CLAIMED', 'PICKED_UP', 'DELIVERED', 'CANCELLED'];

export interface NeedUnitRecord {
  id: string;
  shelter_id: string;
  item_type: ItemType;
  quantity: number;
  status: UnitStatus;
  claimed_by?: string | null;
  collection_point_id?: string | null;
  claim_expires_at?: string | null;
  needs_changed?: boolean | null;
  alert_message?: string | null;
  last_status_change_at?: string | null;
}

export interface CollectionPointRecord {
  id: string;
  name: string;
  lat: number;
  lng: number;
  stock_available_blanket: number;
  stock_available_jacket: number;
  stock_reserved_blanket: number;
  stock_reserved_jacket: number;
  stock_delivered_blanket: number;
  stock_delivered_jacket: number;
}

export type UserRole = 'volunteer' | 'shelter' | 'collection_point';

export interface UserProfileRecord {
  user_id: string;
  role: UserRole;
  display_name: string;
  place_id?: string | null;
}

type StockBucket = 'available' | 'reserved' | 'delivered';

function stockField(itemType: ItemType, bucket: StockBucket): string {
  return `stock_${bucket}_${itemType}`;
}

export function availableField(itemType: ItemType): 'stock_available_blanket' | 'stock_available_jacket' {
  return stockField(itemType, 'available') as never;
}
export function reservedField(itemType: ItemType): 'stock_reserved_blanket' | 'stock_reserved_jacket' {
  return stockField(itemType, 'reserved') as never;
}
export function deliveredField(itemType: ItemType): 'stock_delivered_blanket' | 'stock_delivered_jacket' {
  return stockField(itemType, 'delivered') as never;
}
export function itemPlural(itemType: ItemType): 'blankets' | 'jackets' {
  return itemType === 'blanket' ? 'blankets' : 'jackets';
}
