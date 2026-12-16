import { apiRequest } from './client';

export type NotificationItem = {
  _id: string;
  title: string;
  message: string;
  link: string;
  createdAt: string;
  readAt: string | null;
};

export type NotificationList = { items: NotificationItem[]; unreadCount: number; hasNext: boolean };

export function getNotifications(accountId: string, unreadOnly: boolean, page: number, signal?: AbortSignal) {
  return apiRequest<NotificationList>(`/notifications?unreadOnly=${unreadOnly}&page=${page}`, { signal, headers: { 'X-Notification-Account': accountId } });
}

export function markNotificationRead(accountId: string, id: string) {
  return apiRequest<void>(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH', headers: { 'X-Notification-Account': accountId } });
}

export function markAllNotificationsRead(accountId: string) {
  return apiRequest<void>('/notifications/read-all', { method: 'PATCH', headers: { 'X-Notification-Account': accountId } });
}
