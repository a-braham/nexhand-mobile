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
  theme?: 'light' | 'dark' | 'system';
};

export type Category = Schemas['Category'];
export type Sector = Schemas['Sector'];

export type ListResponse<T> = { data: T[] };
/** Cursor-paginated list (API-M1.md, "Pagination"). */
export type Page<T> = { data: T[]; next_cursor?: string | null };

export type UploadPurpose =
  | 'avatar'
  | 'item_photo'
  | 'evidence'
  | 'event_cover'
  | 'venue_photo'
  | 'kyc'
  /** M5: a storefront's banner (public, like item photos). */
  | 'storefront_banner';
/** `kyc` also takes `application/pdf` (API-M4.md "Documents"). */
export type UploadContentType = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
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

export type CoveredBy =
  | 'fee'
  | 'free_band'
  | 'free_quota'
  | 'yard_sale_pass'
  | 'leftover_grace'
  | 'table_booking'
  /** M5: an item at a paid market stall (no listing fee). */
  | 'stall_subscription';

export type LatLng = Schemas['LatLng'];
export type PhotoIn = Schemas['PhotoIn'];

export type Item = Omit<Schemas['Item'], 'status' | 'condition' | 'covered_by'> & {
  status: ItemStatus;
  condition: ItemCondition;
  covered_by?: CoveredBy | (string & {}) | null;
};

export type CreateItem = Omit<Schemas['CreateItem'], 'condition'> & { condition: ItemCondition };
export type PatchItem = Omit<Schemas['PatchItem'], 'condition'> & { condition?: ItemCondition | null };

export type ListingQuote = Omit<Schemas['ListingQuote'], 'covered_by'> & { covered_by: CoveredBy };

export type PaymentStatus = 'pending' | 'confirmed' | 'failed' | 'expired' | 'rejected' | 'cancelled';
export type PaymentPurpose =
  | 'listing_fee'
  | 'renewal'
  | 'band_upgrade'
  | 'boost'
  | 'order_escrow'
  | 'yard_sale_pass'
  | 'table_fee'
  /** M5: one month of a market stall (`ref_type: stall_period`, `details.stall_id`). */
  | 'stall_subscription';

export type PaymentMethod = 'mock' | 'manual' | 'telerivet' | 'momo_openapi';

export type PaymentInstructions = Omit<Schemas['PaymentInstructions'], 'method'> & {
  method: PaymentMethod | (string & {});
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
export type ReportTarget = 'item' | 'user' | 'message' | 'event' | 'review';

// --- Chat, offers, notifications (M1b) ---------------------------------------------

export type OfferStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'expired' | 'countered';
/** Offers and counter-offers (API-M6.md §1): `made_by` / `proposer_id` say whose offer it is. */
export type Offer = Omit<Schemas['Offer'], 'status' | 'made_by'> & { status: OfferStatus; made_by: 'buyer' | 'seller' };

export type MessageKind = 'text' | 'offer' | 'system';
/** System messages: what happened (localise from this; `body` is English). */
export type MessageEvent = 'offer.accepted' | 'offer.declined' | 'offer.withdrawn';
export type Message = Omit<Schemas['Message'], 'kind' | 'offer' | 'event'> & {
  kind: MessageKind;
  offer?: Offer | null;
  event?: MessageEvent | (string & {}) | null;
};

export type ItemLite = Schemas['ItemLite'];
export type UserLite = Schemas['UserLite'];

export type Conversation = Omit<
  Schemas['Conversation'],
  'role' | 'last_message' | 'pending_offer' | 'accepted_offer'
> & {
  role: 'buyer' | 'seller';
  last_message?: Message | null;
  pending_offer?: Offer | null;
  /** The latest accepted offer: the agreed price. */
  accepted_offer?: Offer | null;
};
export type ConversationList = Page<Conversation> & { unread_total: number };
export type OfferResult = { offer: Offer; conversation_id: string };

export type PublicUser = Schemas['PublicUser'];

export type NotificationKind =
  | 'message.new'
  | 'offer.received'
  | 'offer.accepted'
  | 'offer.declined'
  // M6a (API-M6.md)
  | 'offer.countered'
  | 'review.received'
  | 'review.replied'
  | 'payment.confirmed'
  | 'payment.rejected'
  | 'listing.expiring'
  | 'listing.expired'
  | 'listing.removed'
  | 'listing.approved'
  | 'order.paid'
  | 'order.funded'
  | 'order.delivered'
  | 'order.completed'
  | 'order.cancelled'
  | 'order.refunded'
  | 'order.late_payment'
  | 'order.code_locked'
  | 'dispute.opened'
  | 'dispute.message'
  | 'dispute.resolved'
  | 'payout.sent'
  | 'event.published'
  | 'event.in_review'
  | 'event.open'
  | 'event.starting'
  | 'event.changed'
  | 'event.cancelled'
  | 'event.ended'
  | 'event.removed'
  // M4 (API-M4.md "Notifications")
  | 'organizer.approved'
  | 'organizer.rejected'
  | 'booking.confirmed'
  | 'booking.requested'
  | 'booking.new'
  | 'booking.rejected'
  | 'booking.cancelled'
  | 'booking.checked_in'
  | 'booking.no_show'
  | 'booking.contested'
  | 'booking.contest_resolved'
  | 'booking.late_payment'
  | 'event.settled'
  // M5 (API-M5.md)
  | 'verification.approved'
  | 'verification.rejected'
  | 'verification.revoked'
  | 'storefront.removed'
  | 'storefront.restored'
  | 'storefront.new_items'
  | 'market.tomorrow'
  | 'market.day_cancelled'
  | 'stall.requested'
  | 'stall.new'
  | 'stall.renewed'
  | 'stall.cancelled'
  | 'stall.lapsed'
  | 'stall.approved'
  | 'stall.rejected'
  | 'stall.renewal_due'
  | 'stall.grace'
  | 'stall.ended'
  | 'stall.late_payment';

/** Fields depend on the kind (nexhand-api notifications.rs). */
export type NotificationPayload = {
  item_id?: string;
  conversation_id?: string;
  payment_id?: string;
  offer_id?: string;
  purpose?: string;
  title?: string;
  amount_rwf?: number;
  reason?: string;
  sender_name?: string;
  preview?: string;
  active_until?: string;
  // M2a (API-M2.md "Notifications")
  order_id?: string;
  dispute_id?: string;
  payout_id?: string;
  /** Orders: buyer / seller. `event.removed`: host / rsvp. `booking.contest_resolved`: seller / organizer. */
  role?: 'buyer' | 'seller' | 'host' | 'rsvp' | 'organizer';
  kind?: string;
  decision?: string;
  note?: string;
  handover_deadline?: string;
  confirm_deadline?: string;
  // M3 (API-M3.md "Notifications")
  event_id?: string;
  starts_at?: string;
  sold?: number;
  leftovers?: number;
  // M4 (API-M4.md "Notifications")
  /** event.*: which kind of event. */
  type?: 'yard_sale' | 'pop_up' | 'market';
  booking_id?: string;
  application_id?: string;
  /** Table type name. */
  table?: string;
  seller_name?: string;
  /** `booking.cancelled` / `stall.ended`: who cancelled or ended it. */
  by?: 'seller' | 'organizer' | 'staff' | 'system' | 'vendor';
  refund_rwf?: number;
  deposit_rwf?: number;
  payout_rwf?: number;
  contest_until?: string;
  // M5 (API-M5.md "Notifications")
  stall_id?: string;
  stall_type?: string;
  vendor_name?: string;
  /** `stall.renewal_due`: the date (YYYY-MM-DD) to pay by, and how many days are left. */
  due_on?: string;
  days_left?: number;
  /** `stall.grace`: the last day (YYYY-MM-DD) the stall is kept. */
  grace_until?: string;
  /** `market.day_cancelled`: the cancelled day (YYYY-MM-DD). */
  date?: string;
  /** `market.tomorrow`: the vendors there that this member follows. */
  followed_vendors?: string[];
  /** `storefront.new_items`. */
  seller_id?: string;
  slug?: string;
  name?: string;
  count?: number;
  item_ids?: string[];
  titles?: string[];
  /** M6a: `review.received` / `review.replied`. */
  review_id?: string;
  rating?: number;
};

export type AppNotification = Omit<Schemas['Notification'], 'kind' | 'payload'> & {
  kind: NotificationKind | (string & {});
  payload: NotificationPayload;
};
export type NotificationList = Page<AppNotification> & { unread: number };

/** Server → client WebSocket frames (nexhand-api realtime.rs). */
export type RealtimeEvent =
  | { type: 'message.new'; conversation_id: string; message: Message }
  | { type: 'conversation.read'; conversation_id: string; reader_id: string; read_at: string }
  | { type: 'offer.updated'; offer: Offer }
  | { type: 'notification.new'; notification: AppNotification }
  | { type: 'block.changed'; blocker_id: string; blocked_id: string; blocked: boolean }
  /** Sent to both parties after member actions on an order (API-M2.md). */
  | { type: 'order.updated'; order_id: string; status: OrderStatus }
  /** To the host and RSVP'd members when a yard sale changes (API-M3.md). */
  | { type: 'event.updated'; event_id: string; status: EventStatus; open_now: boolean }
  /**
   * To the seller and the organizer after every booking change (API-M4.md); `event_id` and
   * `status` are missing on the variant sent when the deposit escrow moves (`deposit_state`).
   */
  | {
      type: 'booking.updated';
      booking_id: string;
      event_id?: string;
      status?: BookingStatus;
      deposit_state?: DepositState;
    }
  /** To the vendor and the organizer after every stall change (API-M5.md §4). */
  | { type: 'stall.updated'; stall_id: string; event_id: string; status: StallStatus }
  /** Client-side: the socket (re)connected, so anything may have been missed — refetch. */
  | { type: 'resync' };

// --- Buyer Protection: cart, orders, disputes, payouts (M2a, API-M2.md) ---------------

export type CartLine = Schemas['CartLine'];
export type CartGroup = Schemas['CartGroup'];
export type Cart = Schemas['Cart'];

export type Fulfillment = 'pickup' | 'delivery';

export type OrderStatus =
  | 'pending_payment'
  | 'funded'
  | 'delivered'
  | 'completed'
  | 'cancelled'
  | 'refunded'
  | 'disputed'
  | 'resolved';
export const OPEN_ORDER_STATUSES: OrderStatus[] = ['pending_payment', 'funded', 'delivered', 'disputed'];

export type OrderRole = 'buyer' | 'seller';
export type OrderActions = Schemas['OrderActions'];
export type OrderItem = Schemas['OrderItem'];
export type OrderParty = Schemas['OrderParty'];
export type PickupLocation = Schemas['PickupLocation'];

export type DisputeReason = 'not_received' | 'not_as_described' | 'damaged' | 'no_show' | 'other';
export const DISPUTE_REASONS: DisputeReason[] = ['not_received', 'not_as_described', 'damaged', 'no_show', 'other'];
export type DisputeDecision = 'release' | 'refund' | 'split';

export type OrderDispute = Omit<Schemas['OrderDispute'], 'status' | 'reason' | 'decision'> & {
  status: 'open' | 'resolved';
  reason: DisputeReason;
  decision?: DisputeDecision | null;
};

// M2b: escrow on Solana (API-M2.md "M2b").
export type ChainAction =
  | 'fund'
  | 'mark_delivered'
  | 'open_dispute'
  | 'release'
  | 'refund'
  | 'resolve'
  | 'close'
  /** M3 leftover: USDC left in a payee's wallet after `expire`, moved to the ramp. */
  | 'sweep';
export type ChainTx = Omit<Schemas['ChainTx'], 'action' | 'status'> & {
  action: ChainAction | (string & {});
  status: 'sent' | 'confirmed' | 'failed' | (string & {});
};
export type OrderChain = Omit<Schemas['OrderChain'], 'transactions'> & { transactions: ChainTx[] };
export type SettlementBackend = 'ledger' | 'solana';
/** Where an order's escrowed money is, as settled (`Order.escrow_state`). */
export type EscrowState = 'funded' | 'delivered' | 'released' | 'refunded' | 'disputed' | 'resolved';

export type Order = Omit<
  Schemas['Order'],
  'status' | 'fulfillment' | 'my_role' | 'payment' | 'dispute' | 'settlement_backend' | 'chain' | 'escrow_state'
> & {
  status: OrderStatus;
  fulfillment: Fulfillment;
  my_role: OrderRole | 'staff';
  payment?: Payment | null;
  dispute?: OrderDispute | null;
  settlement_backend: SettlementBackend | (string & {});
  chain?: OrderChain | null;
  escrow_state?: EscrowState | (string & {}) | null;
};

export type CheckoutFailure = Omit<Schemas['CheckoutFailure'], 'reason'> & {
  reason: 'just_sold' | 'unavailable' | (string & {});
};
export type CheckoutResult = { checkout_id: string; orders: Order[]; failed: CheckoutFailure[] };

export type DisputeMessage = Omit<Schemas['DisputeMessage'], 'author_role'> & {
  author_role: 'buyer' | 'seller' | 'arbiter';
};
export type Dispute = Omit<Schemas['Dispute'], 'status' | 'reason' | 'decision' | 'messages'> & {
  status: 'open' | 'resolved';
  reason: DisputeReason;
  decision?: DisputeDecision | null;
  messages: DisputeMessage[];
};

export type PayoutStatus = 'pending' | 'sending' | 'sent' | 'failed';
export type Payout = Omit<Schemas['Payout'], 'kind' | 'status'> & {
  kind: 'seller' | 'refund' | 'organizer' | 'deposit' | (string & {});
  status: PayoutStatus;
};
export type PayoutMethod = Schemas['PayoutMethod'];

// --- Yard sales (M3, API-M3.md) ----------------------------------------------------------

export type EventType = 'yard_sale' | 'pop_up' | 'market';
export type EventStatus =
  | 'draft'
  | 'in_review'
  | 'pending_payment'
  | 'published'
  | 'ended'
  | 'cancelled'
  | 'removed';
/** `GET /v1/me/events?status=`: a status, `current` (draft, in_review, pending_payment, published) or `past` (ended, cancelled, removed). */
export type EventListFilter = EventStatus | 'current' | 'past';
export const CURRENT_EVENT_STATUSES: EventStatus[] = ['draft', 'in_review', 'pending_payment', 'published'];
/** Why the viewer sees the exact address. */
export type AddressVisible = 'host' | 'rsvp' | 'order' | 'staff' | 'public';

/** One opening window of a yard sale (ISO 8601, UTC). Named to avoid the auth `Session`. */
export type EventSession = Schemas['Session'];
export type EventHost = Schemas['EventHost'];

/** The API's `Event` (named so it doesn't shadow the DOM `Event`). */
export type SaleEvent = Omit<
  Schemas['Event'],
  'type' | 'status' | 'address_visible' | 'booking_mode' | 'my_booking' | 'my_stall'
> & {
  type: EventType | (string & {});
  status: EventStatus;
  address_visible?: AddressVisible | null;
  /** Pop-ups only (API-M4.md). */
  booking_mode?: BookingMode | null;
  my_booking?: MyBooking | null;
  /** Markets only (API-M5.md §3): the viewer's live stall. */
  my_stall?: { id: string; status: StallStatus } | null;
};

export type CreateEvent = Omit<Schemas['CreateEvent'], 'type'> & { type: EventType };
export type PatchEvent = Schemas['PatchEvent'];

export type AttachFailureReason = 'not_found' | 'not_attachable' | 'at_other_event' | 'limit';
export type AttachFailure = Omit<Schemas['AttachFailure'], 'reason'> & {
  reason: AttachFailureReason | (string & {});
};
export type AttachResult = { event: SaleEvent; attached: string[]; failed: AttachFailure[] };

export type EventQuote = Schemas['EventQuote'];
export type EventPublishResult = { event: SaleEvent; payment?: Payment | null; quote: EventQuote };

export type YardSalePricing = Schemas['YardSale'];
export type YardSaleSuggestion = Schemas['YardSaleSuggestion'];

/** What an item (API) shows about its yard sale. */
export type ItemEvent = Schemas['ItemEvent'];
/** Where a yard sale order is picked up; the address only once funded. */
export type OrderYardSale = Schemas['OrderYardSale'];

// --- Pop-ups and organizers (M4, API-M4.md) ----------------------------------------------

export type BookingMode = 'auto' | 'approval';
export type BookingStatus =
  | 'pending_payment'
  | 'pending_approval'
  | 'confirmed'
  | 'checked_in'
  | 'no_show'
  | 'cancelled'
  | 'rejected';
/**
 * `GET /v1/me/bookings?status=`: current = pending_payment, pending_approval, confirmed, and checked_in while the
 * pop-up is still running; past = the rest.
 */
export type BookingListFilter = BookingStatus | 'current' | 'past';
/** A booking that holds a table. */
export const LIVE_BOOKING_STATUSES: BookingStatus[] = ['pending_payment', 'pending_approval', 'confirmed', 'checked_in'];
export type FeeState = 'pending' | 'held' | 'refunded' | 'settled';
export type DepositState = 'none' | 'pending' | 'held' | 'refunded' | 'released';
export type CancelledBy = 'seller' | 'organizer' | 'staff' | 'system';

export type TableType = Schemas['TableType'];
export type VenueRef = Schemas['VenueRef'];
export type OrganizerSummary = Schemas['OrganizerSummary'];
export type MyBooking = Omit<Schemas['MyBooking'], 'status'> & { status: BookingStatus };
export type BookingEvent = Omit<Schemas['BookingEvent'], 'status'> & { status: EventStatus };
export type BookingContest = Omit<Schemas['Contest'], 'decision'> & { decision?: 'refund' | 'release' | null };

export type Booking = Omit<
  Schemas['Booking'],
  'status' | 'fee_state' | 'deposit_state' | 'cancelled_by' | 'event' | 'contest'
> & {
  status: BookingStatus;
  fee_state: FeeState;
  deposit_state: DepositState;
  cancelled_by?: CancelledBy | null;
  event: BookingEvent;
  contest?: BookingContest | null;
};
export type BookingResult = { booking: Booking; payment?: Payment | null };
export type BookingAttachResult = { booking: Booking; attached: string[]; failed: AttachFailure[] };

export type ApplicationStatus = 'pending' | 'approved' | 'rejected';
export type OrganizerApplication = Omit<Schemas['OrganizerApplication'], 'status'> & { status: ApplicationStatus };
export type NewApplication = Schemas['NewApplication'];

// --- Markets, stalls, storefronts, verification (M5, API-M5.md) ---------------------------

export type VerificationStatus = 'pending' | 'approved' | 'rejected' | 'revoked';
export type Verification = Omit<Schemas['Verification'], 'status'> & { status: VerificationStatus };
export type NewVerification = Schemas['NewVerification'];

export type Storefront = Schemas['Storefront'];
export type StorefrontMarket = Schemas['StorefrontMarket'];
export type MyStorefront = Schemas['MyStorefront'];
export type PutStorefront = Schemas['PutStorefront'];
export type StorefrontCard = Schemas['StorefrontCard'];
export type FollowState = Schemas['FollowState'];

/** The weekly rule of a market. `weekdays` are ISO (1 Monday … 7 Sunday); dates are Kigali days. */
export type Recurrence = Schemas['Recurrence'];
export type Vendor = Schemas['Vendor'];
export type MarketSummary = Schemas['MarketSummary'];

export type StallStatus =
  | 'pending_payment'
  | 'pending_approval'
  | 'active'
  | 'grace'
  | 'ended'
  | 'cancelled'
  | 'rejected';
/** `GET /v1/me/stalls?status=`: current = pending_payment, pending_approval, active, grace; past = the rest. */
export type StallListFilter = StallStatus | 'current' | 'past';
export const LIVE_STALL_STATUSES: StallStatus[] = ['pending_payment', 'pending_approval', 'active', 'grace'];
export type PeriodStatus = 'pending' | 'paid' | 'settled' | 'refunded' | 'cancelled';
export type StallPeriod = Omit<Schemas['StallPeriod'], 'status'> & { status: PeriodStatus };
export type StallMarket = Omit<Schemas['StallMarket'], 'status'> & { status: EventStatus };
export type StallRenewal = Schemas['Renewal'];
export type StallEndedBy = 'vendor' | 'organizer' | 'staff' | 'system';

export type Stall = Omit<Schemas['Stall'], 'status' | 'periods' | 'market' | 'ended_by'> & {
  status: StallStatus;
  periods: StallPeriod[];
  market: StallMarket;
  ended_by?: StallEndedBy | (string & {}) | null;
};
export type StallResult = { stall: Stall; payment?: Payment | null };
export type StallAttachResult = { stall: Stall; attached: string[]; failed: AttachFailure[] };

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
  /** `wrong_code`: pickup-code tries left (0 = handover just locked). */
  tries_left?: number | null;
  /** `wrong_code` (when it locks) and `code_locked`: when handover opens again (ISO). */
  locked_until?: string | null;
};

// --- M6a: reviews, reputation, preferences (API-M6.md) ---------------------------------

/** Sales, disputes lost, followers (storefronts only) and reviews (design brief §2.2). */
export type Reputation = Schemas['Reputation'];
export type Review = Schemas['Review'];
export type UserReviews = Schemas['UserReviews'];
/** `GET /users/{id}/reviews` → `summary` (M6a.1): average and `stars` are null below `reviews.min_to_show`. */
export type ReviewSummary = Schemas['ReviewSummary'];
export type ReviewsConfig = Schemas['Reviews'];

export type NotificationCategory = 'messages' | 'offers' | 'listings' | 'events' | 'following' | 'reviews';
export type NotificationPref = { category: NotificationCategory | (string & {}); push: boolean };
export type NotificationPrefs = { data: NotificationPref[] };
