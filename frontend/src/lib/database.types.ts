export type ItemType = 'blanket' | 'jacket';
export type UnitStatus = 'OPEN' | 'CLAIMED' | 'PICKED_UP' | 'DELIVERED' | 'CANCELLED';
export type UserRole = 'volunteer' | 'shelter' | 'collection_point';

export interface CollectionPoint {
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

export interface Shelter {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface NeedUnit {
  id: string;
  shelter_id: string;
  item_type: ItemType;
  quantity: number;
  status: UnitStatus;
  claimed_by: string | null;
  volunteer_display_name: string | null;
  collection_point_id: string | null;
  claim_expires_at: string | null;
  needs_changed: boolean;
  alert_message: string | null;
  last_status_change_at: string | null;
  created_at: string;
}

export interface UserProfile {
  user_id: string;
  role: UserRole;
  display_name: string;
  place_id: string | null;
}

// ── Minimal Supabase DB type map ─────────────────────────────
// Using explicit Insert/Update row types so the generated client
// does not infer `never` for insert/update arguments.

export type NeedUnitInsert = {
  shelter_id: string;
  item_type: ItemType;
  quantity: number;
  status: UnitStatus;
  needs_changed: boolean;
  claimed_by?: string | null;
  volunteer_display_name?: string | null;
  collection_point_id?: string | null;
  claim_expires_at?: string | null;
  alert_message?: string | null;
  last_status_change_at?: string | null;
};

export type CollectionPointUpdate = {
  stock_available_blanket?: number;
  stock_available_jacket?: number;
  stock_reserved_blanket?: number;
  stock_reserved_jacket?: number;
  stock_delivered_blanket?: number;
  stock_delivered_jacket?: number;
};

export type UserProfileInsert = {
  user_id: string;
  role: UserRole;
  display_name: string;
  place_id?: string | null;
};

export type Database = {
  public: {
    Tables: {
      collection_points: {
        Row: CollectionPoint;
        Insert: Omit<CollectionPoint, 'id'>;
        Update: CollectionPointUpdate;
      };
      shelters: {
        Row: Shelter;
        Insert: Omit<Shelter, 'id'>;
        Update: Partial<Shelter>;
      };
      need_units: {
        Row: NeedUnit;
        Insert: NeedUnitInsert;
        Update: Partial<NeedUnitInsert>;
      };
      user_profiles: {
        Row: UserProfile;
        Insert: UserProfileInsert;
        Update: Partial<UserProfileInsert>;
      };
    };
    // RPC functions — Args use Record<string,unknown> so the second
    // parameter of supabase.rpc() is typed as an optional object, not
    // `undefined`. We call rpc() with explicit casts via the typed
    // wrappers in api/mutations.ts so this generic typing is intentional.
    Functions: {
      claim_unit:              { Args: Record<string, unknown>; Returns: unknown };
      pick_up_unit:            { Args: Record<string, unknown>; Returns: unknown };
      deliver_unit:            { Args: Record<string, unknown>; Returns: unknown };
      release_expired_claims:  { Args: Record<string, unknown>; Returns: unknown };
      edit_need:               { Args: Record<string, unknown>; Returns: unknown };
    };
    Enums: Record<string, never>;
  };
};
