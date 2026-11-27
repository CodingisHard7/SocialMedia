import { useQuery } from '@tanstack/react-query';
import { backend } from '@/api/backend';

/** The signed-in user's plan, limits, credits and Paddle checkout config. */
export function useEntitlement() {
  return useQuery({ queryKey: ['entitlement'], queryFn: () => backend.billing.status(), staleTime: 15000 });
}
