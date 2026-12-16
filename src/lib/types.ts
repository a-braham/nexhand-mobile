/** API types — mirror nexhand-docs/API-M0.md (authoritative: nexhand-api /openapi.json). */

export type Locale = 'en' | 'rw';

export type Role =
  | 'member'
  | 'verified_seller'
  | 'organizer'
  | 'moderator'
  | 'support'
  | 'arbiter'
  | 'finance'
  | 'admin';

export type User = {
  id: string;
  phone: string;
  name: string | null;
  avatar_url: string | null;
  locale: Locale;
  roles: Role[];
  status: string;
  created_at: string;
};

export type OtpRequestResponse = {
  phone: string;
  expires_in: number;
  retry_after: number;
  /** Only present when the API runs with APP_ENV=development. */
  dev_code?: string;
};

export type TokenResponse = {
  access_token: string;
  refresh_token: string;
  token_type: 'Bearer';
  expires_in: number;
  is_new_user: boolean;
  user: User;
};

export type UpdateMe = {
  name?: string;
  locale?: Locale;
  avatar_url?: string | null;
};

export type Category = {
  id: number;
  parent_id: number | null;
  slug: string;
  name_en: string;
  name_rw: string;
};

export type Sector = {
  id: number;
  district: string;
  name: string;
};

export type ListResponse<T> = { data: T[] };

export type UploadPurpose = 'avatar' | 'item_photo';
export type UploadContentType = 'image/jpeg' | 'image/png' | 'image/webp';

export type UploadResponse = {
  upload_url: string;
  method: 'PUT';
  headers: Record<string, string>;
  object_key: string;
  public_url: string;
  expires_in: number;
};

/** RFC 7807 problem body returned on errors. */
export type Problem = {
  type?: string;
  title?: string;
  status?: number;
  code?: string;
  detail?: string;
};
