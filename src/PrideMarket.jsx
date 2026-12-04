import React from 'react';
import {MarketBrowser} from './PrideStore';
import {MARKET_API} from './prideMarketUtils';
export default function PrideMarket({prideId,centerName,apiBase=MARKET_API}) {
  if(!/^[1-9]\d*$/.test(String(prideId||'')))return <p role="alert">Choose a Pride center to view its market.</p>;
  return <section className="pmk pmk-embedded"><MarketBrowser key={`${apiBase}:${prideId}`} prideId={prideId} centerName={centerName} apiBase={apiBase}/></section>;
}
