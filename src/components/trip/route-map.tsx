'use client';

import * as React from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Compass, Maximize2, MapPin } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { RouteStop, TravelMode } from '@/types/trip';

export interface RouteMapProps {
  stops: RouteStop[];
  selectedStopId?: string | null;
  onSelectStop?: (stopId: string) => void;
  className?: string;
}

const TRAVEL_MODE_STYLES: Record<
  TravelMode,
  { label: string; color: string; dashArray?: string }
> = {
  car: { label: 'Car / Cab', color: '#3b82f6' },
  bus: { label: 'Bus', color: '#f59e0b', dashArray: '8, 5' },
  train: { label: 'Train', color: '#8b5cf6', dashArray: '10, 6' },
  flight: { label: 'Flight', color: '#0ea5e9', dashArray: '5, 8' },
  bike: { label: 'Bike / Two-wheeler', color: '#10b981', dashArray: '6, 4' },
  walk: { label: 'Walking', color: '#14b8a6', dashArray: '2, 6' },
};

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatPopupTime(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function hasValidCoordinates(
  stop: RouteStop
): stop is RouteStop & { lat: number; lng: number } {
  return (
    typeof stop.lat === 'number' &&
    Number.isFinite(stop.lat) &&
    typeof stop.lng === 'number' &&
    Number.isFinite(stop.lng)
  );
}

export function RouteMap({
  stops,
  selectedStopId,
  onSelectStop,
  className,
}: RouteMapProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const mapRef = React.useRef<L.Map | null>(null);
  const layerGroupRef = React.useRef<L.LayerGroup | null>(null);

  const sortedStops = React.useMemo(
    () => [...stops].sort((a, b) => a.order - b.order),
    [stops]
  );

  const mappedStops = React.useMemo(
    () => sortedStops.filter(hasValidCoordinates),
    [sortedStops]
  );

  const fitMapBounds = React.useCallback(() => {
    const map = mapRef.current;
    if (!map || mappedStops.length === 0) return;

    if (mappedStops.length === 1) {
      map.setView([mappedStops[0].lat, mappedStops[0].lng], 11, {
        animate: true,
      });
      return;
    }

    const bounds = L.latLngBounds(
      mappedStops.map((stop) => [stop.lat, stop.lng] as [number, number])
    );
    map.fitBounds(bounds, {
      padding: [44, 44],
      maxZoom: 13,
      animate: true,
    });
  }, [mappedStops]);

  const hasMappedStops = mappedStops.length > 0;

  // Initialize Leaflet map instance once when we have coordinates to show
  React.useEffect(() => {
    if (!hasMappedStops) {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
      }
      return;
    }

    if (!containerRef.current || mapRef.current) {
      return;
    }

    const map = L.map(containerRef.current, {
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = layerGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [hasMappedStops]);

  // Update markers and polylines whenever stops or selection change
  React.useEffect(() => {
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup || mappedStops.length === 0) {
      return;
    }

    layerGroup.clearLayers();

    // Draw polylines between consecutive mapped stops
    for (let i = 0; i < mappedStops.length - 1; i += 1) {
      const current = mappedStops[i];
      const next = mappedStops[i + 1];
      const modeStyle = current.travelModeToNext
        ? TRAVEL_MODE_STYLES[current.travelModeToNext]
        : { label: 'Route', color: '#64748b', dashArray: '4, 6' };

      const polyline = L.polyline(
        [
          [current.lat, current.lng],
          [next.lat, next.lng],
        ],
        {
          color: modeStyle.color,
          weight: 3.5,
          opacity: 0.85,
          dashArray: modeStyle.dashArray,
        }
      );

      polyline.bindTooltip(
        `${escapeHtml(current.name)} → ${escapeHtml(next.name)} (${modeStyle.label})`,
        {
          sticky: true,
          direction: 'top',
        }
      );

      polyline.addTo(layerGroup);
    }

    // Draw numbered markers for each mapped stop
    mappedStops.forEach((stop) => {
      const routeIndex = sortedStops.findIndex((s) => s.id === stop.id);
      const displayNumber = routeIndex >= 0 ? routeIndex + 1 : 1;
      const isOrigin = routeIndex === 0;
      const isDestination =
        sortedStops.length > 1 && routeIndex === sortedStops.length - 1;
      const isSelected = selectedStopId === stop.id;

      let bgColor = '#2563eb'; // primary blue
      if (isOrigin) bgColor = '#059669'; // emerald
      else if (isDestination) bgColor = '#e11d48'; // rose

      const icon = L.divIcon({
        className: 'tripsplit-map-marker',
        html: `<div style="
          display:flex;
          align-items:center;
          justify-content:center;
          width:${isSelected ? 34 : 28}px;
          height:${isSelected ? 34 : 28}px;
          border-radius:9999px;
          background:${bgColor};
          color:#ffffff;
          font-weight:700;
          font-size:${isSelected ? 13 : 12}px;
          border:2.5px solid #ffffff;
          box-shadow:0 2px 8px rgba(0,0,0,0.35)${
            isSelected ? ', 0 0 0 3px rgba(59,130,246,0.45)' : ''
          };
          transition:transform 150ms ease;
        ">${displayNumber}</div>`,
        iconSize: isSelected ? [34, 34] : [28, 28],
        iconAnchor: isSelected ? [17, 17] : [14, 14],
        popupAnchor: [0, -16],
      });

      const arrival = formatPopupTime(stop.arrivalAt);
      const departure = formatPopupTime(stop.departureAt);
      const timeLines: string[] = [];
      if (arrival) timeLines.push(`Arr: ${escapeHtml(arrival)}`);
      if (departure) timeLines.push(`Dep: ${escapeHtml(departure)}`);
      if (stop.durationLabel) {
        timeLines.push(`Stay: ${escapeHtml(stop.durationLabel)}`);
      }

      const popupHtml = `
        <div style="min-width:170px;max-width:240px;font-family:inherit;line-height:1.4;">
          <div style="font-weight:600;font-size:13px;margin-bottom:2px;">
            ${displayNumber}. ${escapeHtml(stop.name)}
          </div>
          ${
            stop.location
              ? `<div style="font-size:11px;opacity:0.75;margin-bottom:4px;">${escapeHtml(stop.location)}</div>`
              : ''
          }
          ${
            timeLines.length > 0
              ? `<div style="font-size:11px;margin-bottom:4px;">${timeLines.join(' · ')}</div>`
              : ''
          }
          ${
            stop.notes
              ? `<div style="font-size:11px;opacity:0.85;border-top:1px solid rgba(128,128,128,0.2);padding-top:4px;margin-top:4px;">${escapeHtml(stop.notes)}</div>`
              : ''
          }
        </div>
      `;

      const marker = L.marker([stop.lat, stop.lng], { icon });
      marker.bindPopup(popupHtml);
      marker.on('click', () => {
        onSelectStop?.(stop.id);
      });
      marker.addTo(layerGroup);
    });

    fitMapBounds();
  }, [mappedStops, sortedStops, selectedStopId, onSelectStop, fitMapBounds]);

  if (mappedStops.length === 0) {
    return (
      <div
        className={cn(
          'flex h-[360px] lg:h-[500px] w-full flex-col items-center justify-center rounded-xl border border-dashed bg-muted/25 p-6 text-center',
          className
        )}
      >
        <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Compass className="size-6" />
        </div>
        <h3 className="text-sm font-semibold">No map coordinates yet</h3>
        <p className="mt-1 max-w-xs text-xs text-muted-foreground">
          Add stops with recognizable city or place names to automatically
          plot your route on the interactive map.
        </p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'relative h-[360px] lg:h-[500px] w-full overflow-hidden rounded-xl border bg-muted/20 shadow-xs',
        // Dark-mode friendly OSM tile & popup styling
        'dark:[&_.leaflet-tile-pane]:brightness-90 dark:[&_.leaflet-tile-pane]:contrast-95 dark:[&_.leaflet-tile-pane]:hue-rotate-180 dark:[&_.leaflet-tile-pane]:invert',
        'dark:[&_.leaflet-popup-content-wrapper]:bg-card dark:[&_.leaflet-popup-content-wrapper]:text-card-foreground dark:[&_.leaflet-popup-tip]:bg-card',
        'dark:[&_.leaflet-control-attribution]:bg-card/80 dark:[&_.leaflet-control-attribution]:text-muted-foreground',
        className
      )}
    >
      <div ref={containerRef} className="h-full w-full z-0" />

      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex items-center gap-2">
        <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border bg-background/90 px-2.5 py-1 text-xs font-medium shadow-sm backdrop-blur-xs">
          <MapPin className="size-3.5 text-primary" />
          <span>
            {mappedStops.length} of {sortedStops.length} mapped
          </span>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={fitMapBounds}
          className="pointer-events-auto rounded-full border bg-background/90 shadow-sm backdrop-blur-xs"
        >
          <Maximize2 className="size-3" />
          Fit Route
        </Button>
      </div>
    </div>
  );
}

export default RouteMap;
