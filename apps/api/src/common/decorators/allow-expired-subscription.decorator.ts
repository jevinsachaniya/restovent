import { SetMetadata } from '@nestjs/common';

export const ALLOW_EXPIRED_SUBSCRIPTION_KEY = 'allowExpiredSubscription';
export const AllowExpiredSubscription = () =>
  SetMetadata(ALLOW_EXPIRED_SUBSCRIPTION_KEY, true);
