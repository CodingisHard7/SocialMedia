import { useQuery } from '@tanstack/react-query';
import { backend } from '@/api/backend';
import { useAuth } from '@/lib/AuthContext';
import { buildNotifications, unreadSince } from '@/lib/notifications';

/** Everything for the Notifications page and the nav badge. Checks every minute. */
export function useNotifications() {
  const { user } = useAuth();
  const list = useQuery({ queryKey: ['notifications'], queryFn: backend.notifications.list, refetchInterval: 60_000, enabled: !!user, select: buildNotifications });
  const settings = useQuery({ queryKey: ['account-settings', user?.id], queryFn: () => backend.accountSettings.get(user.id), enabled: !!user });
  const seenAt = settings.data?.notifications_seen_at || null;
  const items = list.data || [];
  return { items, seenAt, unread: settings.data ? unreadSince(items, seenAt) : 0, isLoading: list.isLoading, error: list.error };
}
