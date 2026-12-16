export * from './types.js';

export {
  STARTING_AIRPORT_CATALOG,
  GLOBAL_AIRPORT_COUNT,
  searchStartingAirports,
  resolveStartingAirport,
  formatStartingAirportLabel,
  type StartingAirportOption,
  type ResolvedStartingAirport,
} from './airports.js';

export {
  resolveAirlineName,
  formatAirlineLabel,
} from './airlines.js';

export {
  VERIFIED_TRUTH_LABELS,
  isVerifiedTruthLabel,
  createDefaultSelection,
  applyPresetSelection,
  resolveSelectedHotel,
  roundUsd,
  computeTripTotals,
  escapeCsvCell,
  formatUsd,
  formatSignedUsd,
  exportPlanCsv,
} from './exporters/csv-export.js';

export { exportPlainSummary } from './exporters/summary-export.js';

export {
  encodePlanCode,
  decodePlanCode,
  isYoutubeOnlyUrl,
  isNonWikipediaBookingUrl,
  type PlanCodeEnvelope,
} from './exporters/plan-code.js';

export {
  escHtml,
  safeUrl,
  isLocalOfflinePhoto,
  renderOfflineRobbieHtml,
  renderOfflineGridHtml,
} from './exporters/static-html.js';

export {
  RobbieTripView,
  type RobbieTripViewProps,
} from './components/RobbieTripView.js';

export {
  DestinationsGridView,
  SAMPLED_SUMMER_2027_DATES,
  computeDisplayedDestinationTotal,
  type DestinationsGridViewProps,
} from './components/DestinationsGridView.js';

export {
  CityMap,
  type CityMapProps,
} from './components/CityMap.js';

export {
  DreamFlowWizard,
  mapElicitationToUtilityParams,
  type DreamFlowWizardProps,
  type ParetoCandidateView,
  type TopDateRangeView,
  type ExtensionScoutSuggestion,
  type DataFreshnessView,
  type SolveResponseView,
} from './components/DreamFlowWizard.js';
