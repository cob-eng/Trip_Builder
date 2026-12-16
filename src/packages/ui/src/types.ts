/**
 * @tripbuilder/ui — Canonical UI view models and truth-labeled pricing contracts.
 * Privacy rule: zero personal account numbers, balances, or credentials.
 * Truth rule: every dollar figure carries a TruthLabel and provenance;
 * 'estimate' and 'gap' values are strictly quarantined out of verified totals and CSV exports.
 */

export type TruthLabel = 'live' | 'cached' | 'manual' | 'estimate' | 'gap';

export type PresetTier = 'value' | 'mid' | 'luxury';

export type NightsOption = 5 | 7 | 10 | 14;

export interface PriceProvenance {
  source: string;
  checkedAt: string;
  url?: string | undefined;
  truthLabel: TruthLabel;
  note?: string | undefined;
}

export interface HotelOption {
  id: string;
  name: string;
  neighborhood: string;
  tier: PresetTier;
  nights: number;
  grossUsd: number | null;
  creditUsd: number;
  creditLabel?: string | undefined;
  contingentCredit?: boolean | undefined;
  contingentNote?: string | undefined;
  splitEligible?: boolean | undefined;
  splitCreditUsd?: number | undefined;
  splitGrossUsd?: number | undefined;
  splitLabel?: string | undefined;
  nonEditCreditNote?: string | undefined;
  perks: string[];
  cancellation: string;
  localPhotoPath?: string | undefined;
  localPhotoAlt?: string | undefined;
  localPhotoCaption?: string | undefined;
  localPhotoWidth?: number | undefined;
  localPhotoHeight?: number | undefined;
  spritePhoto?: DestinationSpritePhoto | undefined;
  provenance: PriceProvenance;
}

export interface StopOption {
  id: string;
  city: string;
  country: string;
  datesLabel: string;
  nights: number;
  defaultHotelByPreset: Record<PresetTier, string>;
  hotels: HotelOption[];
  paymentNote: string;
  youtubeFeelUrl?: string | undefined;
  bookingUrl?: string | undefined;
  localPhotoPath?: string | undefined;
  localPhotoAlt?: string | undefined;
  localPhotoCaption?: string | undefined;
  localPhotoAttribution?: string | undefined;
  localPhotoWidth?: number | undefined;
  localPhotoHeight?: number | undefined;
}

export interface ShapeAlternative {
  id: string;
  mode: 'baseline' | 'stretch' | 'live_large' | 'slow_deep' | 'swap';
  title: string;
  summary: string;
  giveUp: string;
  deltaUsd: number | null;
  unpricedNights: number;
  truthLabel: TruthLabel;
  sourceNote: string;
}

export interface ExcursionCardModel {
  id: string;
  stopId: string;
  city: string;
  title: string;
  summary: string;
  category: 'anchor' | 'addon' | 'luxury_addon';
  defaultEnabled: boolean;
  priceUsd: number | null;
  perGroupNote: string;
  durationLabel: string;
  localPhotoPath?: string | undefined;
  localPhotoAlt?: string | undefined;
  localPhotoCaption?: string | undefined;
  localPhotoAttribution?: string | undefined;
  localPhotoWidth?: number | undefined;
  localPhotoHeight?: number | undefined;
  spritePhoto?: DestinationSpritePhoto | undefined;
  isTrap?: boolean | undefined;
  source: string;
  sourceUrl: string;
  checkedAt: string;
  truthLabel: TruthLabel;
}

export interface TransportHop {
  id: string;
  fromCity: string;
  toCity: string;
  mode: 'flight' | 'rail' | 'ferry' | 'surface';
  durationLabel: string;
  datesLabel: string;
  fareUsd: number | null;
  truthLabel: TruthLabel;
  source: string;
  sourceUrl?: string | undefined;
  checkedAt: string;
  gapReason?: string | undefined;
  leads: string[];
}

export interface ExtensionIdea {
  id: string;
  title: string;
  kind: 'within_trip_swap' | 'day_trip' | 'contingent_flight_change';
  transitLabel: string;
  giveUp: string;
  estimatedDeltaNote: string;
  truthLabel: 'gap' | 'estimate';
  gapReason: string;
  defaultSelected?: boolean | undefined;
}

export interface NamedGap {
  id: string;
  code:
    | 'UNPRICED_HOP'
    | 'UNPRICED_NIGHTS'
    | 'PORTAL_MANUAL_VERIFY'
    | 'DATE_MISMATCH'
    | 'UNVERIFIED_OFFER_TERMS'
    | 'EXTENSION_UNPRICED';
  title: string;
  detail: string;
  affectedItem: string;
  actionHint: string;
}

export interface PaymentRoutingRule {
  stopId: string;
  stopLabel: string;
  strategy: string;
  creditUsd: number;
  contingent: boolean;
  contingentReason?: string | undefined;
}

export interface EraserOption {
  label: string;
  description: string;
  maxOffsetUsd: number;
  contingent: boolean;
  note: string;
}

export interface RobbieTripModel {
  id: string;
  title: string;
  subtitle: string;
  heroPhotoPath?: string | undefined;
  heroPhotoAlt?: string | undefined;
  heroPhotoCaption?: string | undefined;
  heroPhotoAttribution?: string | undefined;
  heroPhotoWidth?: number | undefined;
  heroPhotoHeight?: number | undefined;
  travelers: number;
  routePills: Array<{ stop: string; nightsLabel: string }>;
  freshnessLabel: string;
  checkedAt: string;
  claimDisclaimer: string;
  defaultPreset: PresetTier;
  stops: StopOption[];
  shapes: ShapeAlternative[];
  paymentRouting: PaymentRoutingRule[];
  eraserOption?: EraserOption | undefined;
  excursions: ExcursionCardModel[];
  hops: TransportHop[];
  extensions: ExtensionIdea[];
  gaps: NamedGap[];
}

export interface TripSelectionState {
  preset: PresetTier;
  selectedHotelByStop: Record<string, string>;
  splitByStop: Record<string, boolean>;
  selectedShapeId: string;
  eraserEnabled: boolean;
  enabledExcursionIds: string[];
  selectedExtensionIds: string[];
}

export interface QuarantinedItem {
  label: string;
  reason: string;
  truthLabel: 'estimate' | 'gap';
  unsummedAmountUsd?: number | null | undefined;
}

export interface TripTotalBreakdown {
  hotelsGrossUsd: number;
  hotelsCreditsUsd: number;
  hotelsNetUsd: number;
  hopsUsd: number;
  excursionsUsd: number;
  shapeDeltaUsd: number;
  eraserOffsetUsd: number;
  verifiedGrossUsd: number;
  verifiedCreditsUsd: number;
  verifiedNetUsd: number;
  isPartialTotal: boolean;
  totalLabel: string;
  unpricedReasons: string[];
  quarantinedItems: QuarantinedItem[];
}

export interface DestinationGridCard {
  id: string;
  city: string;
  country: string;
  region: 'Europe' | 'Asia' | 'Americas' | 'Middle East & Africa' | 'Oceania';
  sensoryLine: string;
  bestSeason: string;
  alignedHeadlineUsd: number | null;
  alignedDate: string | null;
  sampledFlightPp?: number | null | undefined;
  cachedHotelNightly?: number | null | undefined;
  flightUsd: number | null;
  flightDate: string | null;
  flightSource: string;
  hotel5nUsd: number | null;
  hotelDate: string | null;
  hotelSource: string;
  checkedAt: string;
  truthLabel: TruthLabel;
  gapCode?: 'DATE_MISMATCH' | 'MISSING_FLIGHT' | 'MISSING_HOTEL' | 'UNPRICED_BOTH' | undefined;
  gapReason?: string | undefined;
  nearbyCorridors: string[];
  localPhotoPath?: string | undefined;
  localPhotoAlt?: string | undefined;
  localPhotoCaption?: string | undefined;
  localPhotoAttribution?: string | undefined;
  localPhotoWidth?: number | undefined;
  localPhotoHeight?: number | undefined;
  photoGapReason?: string | undefined;
}

export interface DestinationSampleFlight {
  farePpUsd: number;
  airline: string;
  stops: number;
  cabin: string;
  source: string;
  url: string | null;
  checkedAt: string;
}

export interface DestinationSampleHotel {
  name: string;
  nightlyUsd: number;
  stars: number | null;
  rating: number | null;
  area: string;
  refundable: boolean;
  source: string;
  url: string | null;
  lat?: number | null | undefined;
  lng?: number | null | undefined;
  coordSource?: string | null | undefined;
  photo?: DestinationSpritePhoto | null | undefined;
}

export interface DestinationSampleSlot {
  isoDate: string;
  dateLabel: string;
  aligned5nUsd: number | null;
  flight: DestinationSampleFlight | null;
  hotels: DestinationSampleHotel[];
  gapReason: string | null;
}

export interface DestinationSpritePhoto {
  spriteUrl: string;
  pos: number;
  count: number;
  alt: string;
  attribution: string;
  actual: boolean;
  label: string;
}

export interface DestinationExcursionItem {
  id: string;
  name: string;
  priceUsd: number;
  defaultIncluded: boolean;
  isTrap?: boolean | undefined;
  priceNote: string;
  duration: string;
  bookingTip: string;
  verdict: string;
  sensory: string;
  photo?: DestinationSpritePhoto | null | undefined;
  lat?: number | null | undefined;
  lng?: number | null | undefined;
  distanceKm?: number | null | undefined;
  coordSource?: string | null | undefined;
}

export interface DestinationCityDetail {
  id: string;
  city: string;
  country: string;
  region: string;
  hood: string;
  entry: string;
  trap: string;
  fareBandUsd: [number, number] | null;
  hotelBandUsd: [number, number] | null;
  anchor?: { lat: number; lng: number } | null | undefined;
  nonhotelDailyUsd?: number | null | undefined;
  hoodPhoto?: DestinationSpritePhoto | null | undefined;
  samples: DestinationSampleSlot[];
  excursions: DestinationExcursionItem[];
}

export interface DreamRewardInput {
  programId: string;
  programName: string;
  kind: 'transferable_points' | 'airline_miles' | 'hotel_credit' | 'free_night_cert';
  amountLabel: string;
}

export interface CardCatalogOption {
  id: string;
  name: string;
  issuer: string;
  annualFeeUsd: number;
  verifiedInDocs: boolean;
  unverified: boolean;
  earn: string;
  lounge: string | null;
  baggage: string | null;
  transferPartners: string | null;
  portalValue: string | null;
  creditNames: string[];
}

export interface UserHeldCardSelection {
  cardId: string;
  held: boolean;
  pointsBalance?: number | undefined;
  anniversaryMonth?: number | undefined;
  enrolledCreditNames?: string[] | undefined;
}

export interface DreamElicitationAnswers {
  dreamPrompt: string;
  homeAirport?: string | undefined;
  startDate: string;
  endDate: string;
  nights: number;
  travelers: number;
  checkedBags: number;
  sitTogether?: boolean | undefined;
  timeValuePerHourUsd: number;
  paceDepth: 'fast_highlights' | 'balanced' | 'slow_deep';
  comfortBudget: 'value' | 'mid_sweet_spot' | 'luxury';
  transitTolerance: 'low_friction' | 'moderate' | 'adventurous';
  experienceFocus: 'food_culture' | 'coast_scenery' | 'mixed_iconic';
  dateFlexibility: 'fixed' | 'plus_minus_3d' | 'month_window';
  rewards: DreamRewardInput[];
  heldCards?: UserHeldCardSelection[] | undefined;
}

export interface ProviderCooldownStatus {
  provider: string;
  status: 'ok' | 'cooldown' | 'cache_only';
  lastCheckedAt: string;
  cooldownUntil?: string | null | undefined;
  cacheAgeMinutes: number;
  note: string;
}
