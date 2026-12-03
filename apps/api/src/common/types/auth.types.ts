import { UserScope } from '@prisma/client';

export interface AuthenticatedUser {
  userId: string;
  email: string;
  fullName: string;
  scope: UserScope;
  roles: string[];
  permissions: string[];
  restaurantId: string | null;
  branchId: string | null;
  sessionId: string;
}

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  scope: UserScope;
  restaurantId: string | null;
  branchId: string | null;
}
