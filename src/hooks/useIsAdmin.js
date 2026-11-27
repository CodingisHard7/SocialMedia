import { useQuery } from '@tanstack/react-query';
import { backend } from '@/api/backend';

/** True for Mosscal admins. The database still checks every admin action itself. */
export function useIsAdmin() {
  const { data } = useQuery({ queryKey: ['is-admin'], queryFn: backend.admin.isAdmin, staleTime: 5 * 60_000 });
  return Boolean(data);
}
