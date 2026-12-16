'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  DestinationExcursionItem,
  DestinationSampleHotel,
} from '../types.js';
import { formatUsd } from '../exporters/csv-export.js';

export interface CityMapProps {
  city: string;
  country: string;
  anchor?: { lat: number; lng: number } | null | undefined;
  hotels: DestinationSampleHotel[];
  selectedHotelIdx: number;
  onSelectHotel: (index: number) => void;
  excursions: DestinationExcursionItem[];
  enabledExcIds: string[];
  onToggleExcursion: (excursionId: string) => void;
}

type MapFilter = 'all' | 'hotels' | 'excursions';

interface PinnedHotel {
  hotel: DestinationSampleHotel;
  index: number;
  lat: number;
  lng: number;
}

interface PinnedExcursion {
  excursion: DestinationExcursionItem;
  index: number;
  lat: number;
  lng: number;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function googleMapsSearchUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function CityMap({
  city,
  country,
  anchor,
  hotels,
  selectedHotelIdx,
  onSelectHotel,
  excursions,
  enabledExcIds,
  onToggleExcursion,
}: CityMapProps): React.JSX.Element {
  const [filter, setFilter] = useState<MapFilter>('all');
  const [mapReady, setMapReady] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const leafletRef = useRef<typeof import('leaflet') | null>(null);
  const mapRef = useRef<import('leaflet').Map | null>(null);
  const layerGroupRef = useRef<import('leaflet').LayerGroup | null>(null);

  // Keep latest callbacks in refs so marker click handlers never go stale
  const onSelectHotelRef = useRef(onSelectHotel);
  onSelectHotelRef.current = onSelectHotel;
  const onToggleExcursionRef = useRef(onToggleExcursion);
  onToggleExcursionRef.current = onToggleExcursion;

  const pinnedHotels = useMemo<PinnedHotel[]>(() => {
    const out: PinnedHotel[] = [];
    hotels.forEach((hotel, index) => {
      if (
        typeof hotel.lat === 'number' &&
        Number.isFinite(hotel.lat) &&
        typeof hotel.lng === 'number' &&
        Number.isFinite(hotel.lng)
      ) {
        out.push({ hotel, index, lat: hotel.lat, lng: hotel.lng });
      }
    });
    return out;
  }, [hotels]);

  const pinnedExcursions = useMemo<PinnedExcursion[]>(() => {
    const out: PinnedExcursion[] = [];
    excursions.forEach((excursion, index) => {
      if (
        typeof excursion.lat === 'number' &&
        Number.isFinite(excursion.lat) &&
        typeof excursion.lng === 'number' &&
        Number.isFinite(excursion.lng)
      ) {
        out.push({ excursion, index, lat: excursion.lat, lng: excursion.lng });
      }
    });
    return out;
  }, [excursions]);

  const totalPins = pinnedHotels.length + pinnedExcursions.length;

  // Reset filter when switching cities
  useEffect(() => {
    setFilter('all');
  }, [city]);

  // Mount & clean up Leaflet map instance when city or anchor changes
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    let invalidateTimer: ReturnType<typeof setTimeout> | null = null;

    const init = async (): Promise<void> => {
      const leafletMod = await import('leaflet');
      const L = leafletMod.default ?? leafletMod;
      if (cancelled || !containerRef.current) return;

      leafletRef.current = L;

      const startLat = anchor?.lat ?? 20;
      const startLng = anchor?.lng ?? 0;
      const startZoom = anchor ? 12 : 2;

      const map = L.map(containerRef.current, {
        center: [startLat, startLng],
        zoom: startZoom,
        zoomControl: true,
        scrollWheelZoom: false,
      });

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      const group = L.layerGroup().addTo(map);
      mapRef.current = map;
      layerGroupRef.current = group;
      setMapReady(true);

      // Handle layout inside <details> or dialog sheet
      invalidateTimer = setTimeout(() => {
        if (!cancelled) map.invalidateSize();
      }, 120);

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => {
          if (!cancelled) map.invalidateSize();
        });
        resizeObserver.observe(containerRef.current);
      }
    };

    void init();

    return () => {
      cancelled = true;
      setMapReady(false);
      if (invalidateTimer) clearTimeout(invalidateTimer);
      if (resizeObserver) resizeObserver.disconnect();
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      layerGroupRef.current = null;
    };
  }, [city, anchor?.lat, anchor?.lng]);

  // Sync markers whenever data, selection, or filter changes
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!mapReady || !L || !map || !group) return;

    group.clearLayers();

    const showHotels = filter === 'all' || filter === 'hotels';
    const showExcursions = filter === 'all' || filter === 'excursions';

    if (showExcursions) {
      for (const item of pinnedExcursions) {
        const isTicked = enabledExcIds.includes(item.excursion.id);
        const label = String(item.index + 1);
        const icon = L.divIcon({
          className: 'fc-map-divicon',
          html: `<span class="fc-pin fc-pin-exc${isTicked ? ' is-on' : ''}">${label}</span>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        const marker = L.marker([item.lat, item.lng], {
          icon,
          zIndexOffset: isTicked ? 200 : 100,
          title: `${item.excursion.name} (${isTicked ? 'Included' : 'Not included'})`,
        });
        marker.bindTooltip(
          `<strong>${escapeHtmlAttr(item.excursion.name)}</strong><br/>${
            item.excursion.priceUsd === 0
              ? 'Free'
              : `${formatUsd(item.excursion.priceUsd)} for 2`
          } · ${isTicked ? 'Included' : 'Click to add'}`,
          { direction: 'top', offset: [0, -12] }
        );
        marker.on('click', () => {
          onToggleExcursionRef.current(item.excursion.id);
        });
        marker.addTo(group);
      }
    }

    if (showHotels) {
      for (const item of pinnedHotels) {
        const isSelected = item.index === selectedHotelIdx;
        const label = `H${item.index + 1}`;
        const icon = L.divIcon({
          className: 'fc-map-divicon',
          html: `<span class="fc-pin fc-pin-hotel${isSelected ? ' is-selected' : ''}">${label}</span>`,
          iconSize: [36, 28],
          iconAnchor: [18, 14],
        });
        const marker = L.marker([item.lat, item.lng], {
          icon,
          zIndexOffset: isSelected ? 400 : 300,
          title: `${item.hotel.name} (${formatUsd(Math.round(item.hotel.nightlyUsd))}/nt)`,
        });
        marker.bindTooltip(
          `<strong>${escapeHtmlAttr(item.hotel.name)}</strong><br/>${formatUsd(
            Math.round(item.hotel.nightlyUsd)
          )}/nt${isSelected ? ' · Selected' : ' · Click to select'}`,
          { direction: 'top', offset: [0, -12] }
        );
        marker.on('click', () => {
          onSelectHotelRef.current(item.index);
        });
        marker.addTo(group);
      }
    }
  }, [
    mapReady,
    pinnedHotels,
    pinnedExcursions,
    selectedHotelIdx,
    enabledExcIds,
    filter,
  ]);

  // Fit bounds when city, filter, or pin coordinates change
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!mapReady || !L || !map) return;

    const coords: Array<[number, number]> = [];
    if (filter === 'all' || filter === 'hotels') {
      for (const item of pinnedHotels) coords.push([item.lat, item.lng]);
    }
    if (filter === 'all' || filter === 'excursions') {
      for (const item of pinnedExcursions) coords.push([item.lat, item.lng]);
    }

    if (coords.length > 0) {
      const bounds = L.latLngBounds(coords);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    } else if (anchor) {
      map.setView([anchor.lat, anchor.lng], 12);
    }
  }, [mapReady, city, filter, pinnedHotels, pinnedExcursions, anchor]);

  return (
    <div className="fc-city-map">
      <div
        className="fc-map-toolbar"
        role="group"
        aria-label="Filter map pins"
      >
        <button
          type="button"
          className={`fc-map-filter-btn${filter === 'all' ? ' is-active' : ''}`}
          aria-pressed={filter === 'all'}
          onClick={() => setFilter('all')}
        >
          All ({totalPins})
        </button>
        <button
          type="button"
          className={`fc-map-filter-btn${filter === 'hotels' ? ' is-active' : ''}`}
          aria-pressed={filter === 'hotels'}
          onClick={() => setFilter('hotels')}
        >
          Hotels ({pinnedHotels.length})
        </button>
        <button
          type="button"
          className={`fc-map-filter-btn${filter === 'excursions' ? ' is-active' : ''}`}
          aria-pressed={filter === 'excursions'}
          onClick={() => setFilter('excursions')}
        >
          Excursions ({pinnedExcursions.length})
        </button>
      </div>

      <div className="fc-map-stage">
        <div
          ref={containerRef}
          className="fc-map-canvas"
          role="region"
          aria-label={`Interactive map of ${city}, ${country}`}
        />
        {totalPins === 0 ? (
          <div className="fc-map-empty-pill" role="status">
            City center — no pinned hotels/sights in this snapshot
          </div>
        ) : null}
      </div>

      <details className="fc-map-list">
        <summary className="fc-map-list-summary">
          <span>
            Map list · {pinnedHotels.length}/{hotels.length} hotels pinned ·{' '}
            {pinnedExcursions.length}/{excursions.length} sights pinned
          </span>
          <span className="fc-map-list-chev" aria-hidden="true">
            ▾
          </span>
        </summary>
        <div className="fc-map-list-body">
          {hotels.length > 0 ? (
            <div className="fc-map-list-group">
              <div className="fc-map-list-heading">Checked hotels</div>
              <ul className="fc-map-rows">
                {hotels.map((hotel, hIdx) => {
                  const hasCoords =
                    typeof hotel.lat === 'number' &&
                    typeof hotel.lng === 'number';
                  const picked = hIdx === selectedHotelIdx;
                  return (
                    <li
                      key={`${hotel.name}-${hIdx}`}
                      className={`fc-map-row${picked ? ' is-active' : ''}`}
                    >
                      <button
                        type="button"
                        className="fc-map-row-btn"
                        aria-pressed={picked}
                        onClick={() => onSelectHotel(hIdx)}
                      >
                        <span
                          className={`fc-map-badge fc-map-badge-hotel${
                            picked ? ' is-selected' : ''
                          }${!hasCoords ? ' is-unpinned' : ''}`}
                        >
                          {hasCoords ? `H${hIdx + 1}` : '–'}
                        </span>
                        <span className="fc-map-row-text">
                          <strong>{hotel.name}</strong>
                          <span className="fc-map-row-meta">
                            {formatUsd(Math.round(hotel.nightlyUsd))}/nt
                            {hotel.area ? ` · ${hotel.area}` : ''}
                          </span>
                        </span>
                      </button>
                      {!hasCoords ? (
                        <a
                          className="fc-map-locate-link"
                          href={googleMapsSearchUrl(
                            `${hotel.name} ${city} ${country}`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Locate on Maps ↗
                        </a>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {excursions.length > 0 ? (
            <div className="fc-map-list-group">
              <div className="fc-map-list-heading">Excursions &amp; sights</div>
              <ul className="fc-map-rows">
                {excursions.map((ex, eIdx) => {
                  const hasCoords =
                    typeof ex.lat === 'number' && typeof ex.lng === 'number';
                  const isTicked = enabledExcIds.includes(ex.id);
                  return (
                    <li
                      key={ex.id}
                      className={`fc-map-row${isTicked ? ' is-active' : ''}`}
                    >
                      <button
                        type="button"
                        className="fc-map-row-btn"
                        aria-pressed={isTicked}
                        onClick={() => onToggleExcursion(ex.id)}
                      >
                        <span
                          className={`fc-map-badge fc-map-badge-exc${
                            isTicked ? ' is-on' : ''
                          }${!hasCoords ? ' is-unpinned' : ''}`}
                        >
                          {hasCoords ? eIdx + 1 : '–'}
                        </span>
                        <span className="fc-map-row-text">
                          <strong>{ex.name}</strong>
                          <span className="fc-map-row-meta">
                            {ex.priceUsd === 0
                              ? 'Free'
                              : `${formatUsd(ex.priceUsd)} for 2`}
                            {typeof ex.distanceKm === 'number'
                              ? ` · ${ex.distanceKm.toFixed(1)} km`
                              : ''}
                            {ex.isTrap ? ' · Skip-default' : ''}
                          </span>
                        </span>
                      </button>
                      {!hasCoords ? (
                        <a
                          className="fc-map-locate-link"
                          href={googleMapsSearchUrl(
                            `${ex.name} ${city} ${country}`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Locate on Maps ↗
                        </a>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>
      </details>
    </div>
  );
}
