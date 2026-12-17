import { API_BASE_URL, apiRequest } from './client';
import type { Business, BusinessInput } from './types';

export const profileContactLabels = {
  division: 'Division',
  district: 'District',
  address: 'Street address',
  contactPhone: 'Business phone',
} satisfies Partial<Record<keyof Business, string>>;

export type ProfileContact = Pick<Business, keyof typeof profileContactLabels>;
type EditableProfile = Omit<BusinessInput, keyof ProfileContact | 'officialName' | 'businessType' | 'sector'>;

export type ProfileChange = {
  id: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
  decidedAt?: string;
  reason?: string | null;
  proposed: Partial<ProfileContact>;
  replacement?: { replacesId: string; originalName: string };
};

export type PendingProfileChange = ProfileChange & {
  businessId: string;
  businessName: string;
  current: ProfileContact;
};

const ownerPath = (businessId: string) => `/businesses/${encodeURIComponent(businessId)}/profile-change`;
const adminPath = (businessId: string, changeId: string) =>
  `/admin/profile-changes/${encodeURIComponent(businessId)}/${encodeURIComponent(changeId)}`;

export const getProfileChange = (id: string, signal?: AbortSignal) =>
  apiRequest<ProfileChange | null>(ownerPath(id), { signal });
export const requestProfileChange = (id: string, body: FormData | (Partial<ProfileContact> & { profileUpdates?: Partial<EditableProfile> })) =>
  apiRequest<ProfileChange & { business?: Business }>(ownerPath(id), { method: 'POST', body });
export const getPendingProfileChanges = (signal?: AbortSignal) =>
  apiRequest<PendingProfileChange[]>('/admin/profile-changes', { signal });
export const decideProfileChange = (businessId: string, changeId: string, decision: 'approved' | 'rejected', reason?: string) =>
  apiRequest<void>(adminPath(businessId, changeId), { method: 'PATCH', body: { decision, reason } });
export const replacementDownloadUrl = (businessId: string, changeId: string) =>
  `${API_BASE_URL}${adminPath(businessId, changeId)}/document`;
