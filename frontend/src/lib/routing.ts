export type UserRole = 'VOLUNTEER' | 'SHELTER' | 'COLLECTION_POINT';
export type Route = 'role-selection' | 'volunteer' | 'shelter' | 'collection-point';

export interface ProfileLike {
  role: UserRole;
}

export function resolveRoute(profile: ProfileLike | null | undefined): Route {
  if (!profile) return 'role-selection';
  switch (profile.role) {
    case 'VOLUNTEER': return 'volunteer';
    case 'SHELTER': return 'shelter';
    case 'COLLECTION_POINT': return 'collection-point';
  }
}
