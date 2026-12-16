/**
 * API types. Shapes come from the generated OpenAPI schema (`npm run gen:api` →
 * src/lib/api-schema.d.ts, from nexhand-api/openapi.json). Where the schema only
 * says `string`, the documented values (API-M0.md, API-M1.md) are narrowed here.
 */
import type { components } from './api-schema';

type Schemas = components['schemas'];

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

export type User = Omit<Schemas['User'], 'locale' | 'roles'> & {
  locale: Locale;
  roles: Role[];
};

export type OtpRequestResponse = Schemas['OtpRequested'];

export type TokenResponse = Omit<Schemas['TokenResponse'], 'user'> & { user: User };

export type UpdateMe = {
  name?: string;
  locale?: Locale;
  avatar_url?: string | null;
};

export type Category = Schemas['Category'];
export type Sector = Schemas['Sector'];

export type ListResponse<T> = { data: T[] };
/** Cursor-paginated list (API-M1.md, "Pagination"). */
export type Page<T> = { data: T[]; next_cursor?: string | null };

export type UploadPurpose = 'avatar' | 'item_photo';
export type UploadContentType = 'image/jpeg' | 'image/png' | 'image/webp';
export type UploadRequest = {
  purpose: UploadPurpose;
  content_type: UploadContentType;
  size_bytes: number;
};
export type UploadResponse = Schemas['UploadResponse'];

// --- Items (M1a) ---------------------------------------------------------------

export type ItemCondition = 'new' | 'like_new' | 'good' | 'fair';
export const ITEM_CONDITIONS: ItemCondition[] = ['new', 'like_new', 'good', 'fair'];

export type ItemStatus =
  | 'draft'
  | 'in_review'
  | 'pending_payment'
  | 'active'
  | 'expired'
  | 'sold'
  | 'archived'
  | 'removed';

export type CoveredBy = 'fee' | 'free_band' | 'free_quota';

export type LatLng = Schemas['LatLng'];
export type PhotoIn = Schemas['PhotoIn'];

export type Item = Omit<Schemas['Item'], 'status' | 'condition'> & {
  status: ItemStatus;
  condition: ItemCondition;
};

export type CreateItem = Omit<Schemas['CreateItem'], 'condition'> & { condition: ItemCondition };
export type PatchItem = Omit<Schemas['PatchItem'], 'condition'> & { condition?: ItemCondition | null };

export type ListingQuote = Omit<Schemas['ListingQuote'], 'covered_by'> & { covered_by: CoveredBy };

export type PaymentStatus = 'pending' | 'confirmed' | 'failed' | 'expired' | 'rejected' | 'cancelled';
export type PaymentPurpose = 'listing_fee' | 'renewal' | 'band_upgrade' | 'boost';

export type PaymentInstructions = Omit<Schemas['PaymentInstructions'], 'method'> & {
  method: 'mock' | 'manual' | (string & {});
};

export type Payment = Omit<Schemas['Payment'], 'status' | 'purpose' | 'instructions' | 'details'> & {
  status: PaymentStatus;
  purpose: PaymentPurpose;
  instructions: PaymentInstructions;
  details: Record<string, unknown>;
};

export type ListingResult = {
  item: Item;
  payment?: Payment | null;
  quote?: ListingQuote | null;
};

export type Pricing = Schemas['Pricing'];
export type BoostOption = Schemas['BoostOption'];

export type FavoriteCard = Schemas['FavoriteCard'];

export type ReportReason =
  | 'prohibited'
  | 'scam'
  | 'wrong_category'
  | 'already_sold'
  | 'offensive'
  | 'other';
export const REPORT_REASONS: ReportReason[] = [
  'prohibited',
  'scam',
  'wrong_category',
  'already_sold',
  'offensive',
  'other',
];
export type ReportTarget = 'item' | 'user';

/** RFC 7807 problem body returned on errors. */
export type Problem = {
  type?: string;
  title?: string;
  status?: number;
  code?: string;
  detail?: string;
  retry_after?: number | null;
  /** `band_upgrade_required`: the band the new price needs and the fee difference. */
  band?: string | null;
  amount_rwf?: number | null;
};
