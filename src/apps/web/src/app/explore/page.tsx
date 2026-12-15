import React from 'react';
import { DestinationsGridView } from '@tripbuilder/ui';
import { SUMMER_2027_110_DESTINATIONS } from '@/lib/sample-data';

export default function ExploreDestinationsPage(): React.JSX.Element {
  return (
    <DestinationsGridView
      destinations={SUMMER_2027_110_DESTINATIONS}
      title="110 Destinations · Summer 2027"
    />
  );
}
