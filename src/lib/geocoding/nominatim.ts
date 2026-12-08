export interface GeocodingResult {
  lat: number;
  lng: number;
  displayName: string;
}

const geocodeCache = new Map<string, GeocodingResult | null>();
const inflightRequests = new Map<string, Promise<GeocodingResult | null>>();

const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/search';
const REQUEST_TIMEOUT_MS = 4500;

/**
 * Resolves a place name or address to lat/lng coordinates via OpenStreetMap Nominatim.
 * Uses an in-memory cache and never throws so stop creation is never blocked offline or when rate-limited.
 */
export async function geocodeLocation(query: string): Promise<GeocodingResult | null> {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return null;
  }

  if (geocodeCache.has(normalized)) {
    return geocodeCache.get(normalized) ?? null;
  }

  const existingInflight = inflightRequests.get(normalized);
  if (existingInflight) {
    return existingInflight;
  }

  const requestPromise = (async (): Promise<GeocodingResult | null> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const url = new URL(NOMINATIM_ENDPOINT);
      url.searchParams.set('q', query.trim());
      url.searchParams.set('format', 'json');
      url.searchParams.set('limit', '1');

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        return null;
      }

      const data = (await response.json()) as Array<{
        lat?: string;
        lon?: string;
        display_name?: string;
      }>;

      if (!Array.isArray(data) || data.length === 0) {
        geocodeCache.set(normalized, null);
        return null;
      }

      const first = data[0];
      const lat = Number.parseFloat(first.lat ?? '');
      const lng = Number.parseFloat(first.lon ?? '');

      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        geocodeCache.set(normalized, null);
        return null;
      }

      const result: GeocodingResult = {
        lat,
        lng,
        displayName: first.display_name || query.trim(),
      };
      geocodeCache.set(normalized, result);
      return result;
    } catch {
      // Graceful fallback: never block or throw on network/rate-limit/abort errors.
      return null;
    } finally {
      clearTimeout(timeoutId);
      inflightRequests.delete(normalized);
    }
  })();

  inflightRequests.set(normalized, requestPromise);
  return requestPromise;
}
