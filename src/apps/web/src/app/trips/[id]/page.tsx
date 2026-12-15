import React from 'react';
import { notFound } from 'next/navigation';
import { RobbieTripView } from '@tripbuilder/ui';
import { getSnapshotById } from '@/lib/sample-data';

export interface TripPageProps {
  params: Promise<{ id: string }>;
}

export default async function TripReportPage({
  params,
}: TripPageProps): Promise<React.JSX.Element> {
  const { id } = await params;
  const trip = getSnapshotById(id);
  if (!trip) {
    notFound();
  }
  return <RobbieTripView trip={trip} />;
}
