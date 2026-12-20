import { supabase } from '../lib/supabase';
import type {
  CollectionPoint,
  CollectionPointUpdate,
  NeedUnit,
  NeedUnitInsert,
  Shelter,
  UserProfile,
  UserProfileInsert,
} from '../lib/database.types';

export type { CollectionPoint, NeedUnit, Shelter, UserProfile };

export async function listCollectionPoints(): Promise<CollectionPoint[]> {
  const { data, error } = await supabase
    .from('collection_points')
    .select('*')
    .order('name');
  if (error) throw new Error(error.message);
  return (data as CollectionPoint[]) ?? [];
}

export async function listShelters(): Promise<Shelter[]> {
  const { data, error } = await supabase
    .from('shelters')
    .select('*')
    .order('name');
  if (error) throw new Error(error.message);
  return (data as Shelter[]) ?? [];
}

export async function listNeedUnits(): Promise<NeedUnit[]> {
  const { data, error } = await supabase
    .from('need_units')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data as NeedUnit[]) ?? [];
}

export async function getProfile(userId: string): Promise<UserProfile | null> {
  const { data, error } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as UserProfile | null);
}

export async function createUserProfile(profile: UserProfileInsert): Promise<void> {
  const { error } = await supabase
    .from('user_profiles')
    .insert(profile as unknown as never);
  if (error) throw new Error(error.message);
}

export async function createNeedUnits(
  units: { shelter_id: string; item_type: 'blanket' | 'jacket'; quantity: number }[],
): Promise<void> {
  const rows: NeedUnitInsert[] = units.map(u => ({
    shelter_id: u.shelter_id,
    item_type: u.item_type,
    quantity: u.quantity,
    status: 'OPEN',
    needs_changed: false,
  }));
  const { error } = await supabase
    .from('need_units')
    .insert(rows as unknown as never[]);
  if (error) throw new Error(error.message);
}

export async function updateStock(
  cpId: string,
  blankets: number,
  jackets: number,
): Promise<void> {
  const patch: CollectionPointUpdate = {
    stock_available_blanket: blankets,
    stock_available_jacket: jackets,
  };
  const { error } = await supabase
    .from('collection_points')
    .update(patch as unknown as never)
    .eq('id', cpId);
  if (error) throw new Error(error.message);
}
