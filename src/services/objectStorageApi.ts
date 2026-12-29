/**
 * SchoolSoul OS — Durable Object & Media Storage Client API
 * Connects frontend modules (student photos, report cards, receipts, staff/school docs,
 * QR media, School Market media) to `/api/v22/storage/objects`.
 */

export type ObjectStorageCategory =
  | 'student-photo'
  | 'staff-document'
  | 'report-card'
  | 'receipt'
  | 'market-media'
  | 'qr-media'
  | 'school-document';

export interface StoredObjectRecord {
  id: string;
  schoolId: string;
  category: ObjectStorageCategory;
  objectKey: string;
  originalFileName: string;
  contentType: string;
  extension: string;
  sizeBytes: number;
  sha256Hex: string;
  backend: 'S3_COMPATIBLE' | 'LOCAL_DURABLE_DISK';
  uploadedByUserId: string;
  uploadedAt: string;
  retentionUntil: string | null;
  deletedAt: string | null;
}

export interface ObjectStorageStatus {
  backend: 'S3_COMPATIBLE' | 'LOCAL_DURABLE_DISK';
  s3Configured: boolean;
  durableCloud: boolean;
  bucket?: string;
  region: string;
  endpointHost?: string;
  missingVars: string[];
  supportedCategories: ObjectStorageCategory[];
  note: string;
}

function getAuthHeaders(): Record<string, string> {
  const token =
    localStorage.getItem('schoolsoul_auth_token') ||
    localStorage.getItem('schoolsoul_token') ||
    sessionStorage.getItem('schoolsoul_token') ||
    '';
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function fetchObjectStorageStatus(): Promise<ObjectStorageStatus> {
  const res = await fetch('/api/v22/storage/objects/status', {
    headers: { ...getAuthHeaders() },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to read object storage status.');
  return data;
}

export async function listStoredObjects(category?: ObjectStorageCategory): Promise<StoredObjectRecord[]> {
  const qs = category ? `?category=${encodeURIComponent(category)}` : '';
  const res = await fetch(`/api/v22/storage/objects${qs}`, {
    headers: { ...getAuthHeaders() },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to list stored objects.');
  return Array.isArray(data.objects) ? data.objects : [];
}

export async function uploadStoredObject(params: {
  category: ObjectStorageCategory;
  fileName: string;
  mimeType: string;
  base64Data: string;
  retentionDays?: number;
  metadata?: Record<string, string>;
}): Promise<{ object: StoredObjectRecord; downloadUrl: string }> {
  const res = await fetch('/api/v22/storage/objects/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'File upload failed.');
  return { object: data.object, downloadUrl: data.downloadUrl };
}

export async function deleteStoredObject(objectId: string): Promise<StoredObjectRecord> {
  const res = await fetch(`/api/v22/storage/objects/${encodeURIComponent(objectId)}`, {
    method: 'DELETE',
    headers: { ...getAuthHeaders() },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'File deletion failed.');
  return data.object;
}
