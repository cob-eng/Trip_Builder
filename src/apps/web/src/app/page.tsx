import React from 'react';
import { CARD_CATALOG } from '@tripbuilder/solver';
import { DreamFlowWizard, type CardCatalogOption } from '@tripbuilder/ui';

const CARD_CATALOG_OPTIONS: CardCatalogOption[] = CARD_CATALOG.map((c) => ({
  id: c.id,
  name: c.name,
  issuer: c.issuer,
  annualFeeUsd: c.annual_fee_usd,
  verifiedInDocs: c.verified_in_docs,
  unverified: c.unverified,
  earn: c.earn,
  lounge: c.lounge,
  baggage: c.baggage,
  transferPartners: c.transfer_partners,
  portalValue: c.portal_value,
  creditNames: c.credits.map((cr) => cr.name),
}));

export default function HomePage(): React.JSX.Element {
  return <DreamFlowWizard cardCatalog={CARD_CATALOG_OPTIONS} />;
}
