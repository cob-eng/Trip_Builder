import {
  DuffelFlightsAdapter,
  ProviderCooldownTracker,
  TravelpayoutsFlightsAdapter,
} from '@tripbuilder/workers';

const sharedCooldowns = new ProviderCooldownTracker();
const sharedDuffel = new DuffelFlightsAdapter();
const sharedTravelpayouts = new TravelpayoutsFlightsAdapter({ cooldowns: sharedCooldowns });

export function getSharedFlightProviders(): {
  readonly cooldowns: ProviderCooldownTracker;
  readonly duffel: DuffelFlightsAdapter;
  readonly travelpayouts: TravelpayoutsFlightsAdapter;
} {
  return {
    cooldowns: sharedCooldowns,
    duffel: sharedDuffel,
    travelpayouts: sharedTravelpayouts,
  };
}
