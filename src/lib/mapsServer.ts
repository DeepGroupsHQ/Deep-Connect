export interface VerifiedPlace {
  id: string;
  name: string;
  address: string;
  location: { lat: number; lng: number };
  rating: number | null;
  userRatingCount: number | null;
  category: string | null;
  openNow: boolean | null;
  googleMapsUri: string | null;
  phoneNumber: string | null;
  websiteUri: string | null;
  distanceKm: number | null;
}

export interface RouteStep {
  instruction: string;
  maneuver: string;
  distanceMeters: number;
  durationSec: number;
}

export interface VerifiedRoute {
  originLabel: string;
  destinationLabel: string;
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  travelMode: 'DRIVE' | 'WALK' | 'TRANSIT' | 'TWO_WHEELER';
  distanceMeters: number;
  distanceText: string;
  durationSec: number;
  durationText: string;
  path: Array<{ lat: number; lng: number }>;
  steps: RouteStep[];
  googleMapsDirectionsUrl: string;
}

export class MapsApiError extends Error {
  status: number;
  quotaExceeded: boolean;

  constructor(message: string, status = 500, quotaExceeded = false) {
    super(message);
    this.name = 'MapsApiError';
    this.status = status;
    this.quotaExceeded = quotaExceeded;
  }
}

function getServerMapsApiKey(): string {
  const key = (
    process.env['GOOGLE_MAPS_API_KEY'] ||
    process.env['VITE_GOOGLE_MAPS_API_KEY'] ||
    ''
  ).trim();
  if (!key) {
    throw new MapsApiError(
      'Google Maps API key is not configured. Enable Google Maps or set VITE_GOOGLE_MAPS_API_KEY in AI Studio Secrets.',
      503,
      false,
    );
  }
  return key;
}

function getRefererHeader(): string {
  const appUrl = (process.env['APP_URL'] || '').trim();
  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    return appUrl.endsWith('/') ? appUrl : `${appUrl}/`;
  }
  return 'http://localhost:3000/';
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function decodeEncodedPolyline(encoded: string): Array<{ lat: number; lng: number }> {
  const coords: Array<{ lat: number; lng: number }> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    coords.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return coords;
}

function parseDurationSec(durationStr: unknown): number {
  if (typeof durationStr !== 'string') return 0;
  const match = durationStr.match(/^(\d+(?:\.\d+)?)s$/);
  return match ? Math.round(Number(match[1])) : 0;
}

function formatDuration(sec: number): string {
  if (sec < 60) return `${Math.max(1, sec)} sec`;
  const totalMins = Math.round(sec / 60);
  if (totalMins < 60) return `${totalMins} min`;
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `${hours} hr ${mins} min` : `${hours} hr`;
}

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

interface RawGooglePlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  rating?: number;
  userRatingCount?: number;
  primaryTypeDisplayName?: { text?: string };
  currentOpeningHours?: { openNow?: boolean };
  googleMapsUri?: string;
  nationalPhoneNumber?: string;
  websiteUri?: string;
}

function mapRawPlace(
  raw: RawGooglePlace,
  refPoint?: { lat: number; lng: number },
): VerifiedPlace | null {
  const lat = raw.location?.latitude;
  const lng = raw.location?.longitude;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;

  return {
    id: raw.id || `place_${lat.toFixed(5)}_${lng.toFixed(5)}`,
    name: raw.displayName?.text || 'Unnamed Place',
    address: raw.formattedAddress || '',
    location: { lat, lng },
    rating: typeof raw.rating === 'number' ? raw.rating : null,
    userRatingCount: typeof raw.userRatingCount === 'number' ? raw.userRatingCount : null,
    category: raw.primaryTypeDisplayName?.text || null,
    openNow:
      typeof raw.currentOpeningHours?.openNow === 'boolean'
        ? raw.currentOpeningHours.openNow
        : null,
    googleMapsUri: raw.googleMapsUri || null,
    phoneNumber: raw.nationalPhoneNumber || null,
    websiteUri: raw.websiteUri || null,
    distanceKm: refPoint ? haversineKm(refPoint.lat, refPoint.lng, lat, lng) : null,
  };
}

async function parseGoogleError(res: Response, fallback: string): Promise<MapsApiError> {
  let msg = fallback;
  let quotaExceeded = res.status === 429;
  try {
    const body = (await res.json()) as {
      error?: { message?: string; status?: string };
    };
    if (body?.error?.message) msg = body.error.message;
    if (
      body?.error?.status === 'RESOURCE_EXHAUSTED' ||
      msg.toLowerCase().includes('quota') ||
      msg.toLowerCase().includes('over_query_limit')
    ) {
      quotaExceeded = true;
    }
  } catch {
    // keep fallback
  }
  if (quotaExceeded) {
    msg = 'Google Maps Platform request quota exceeded. Please try again later or upgrade the Maps API key.';
  } else if (res.status === 403) {
    msg = `Google Maps API access denied: ${msg}`;
  }
  return new MapsApiError(msg, res.status >= 400 ? res.status : 500, quotaExceeded);
}

const PLACES_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.rating',
  'places.userRatingCount',
  'places.primaryTypeDisplayName',
  'places.currentOpeningHours.openNow',
  'places.googleMapsUri',
  'places.nationalPhoneNumber',
  'places.websiteUri',
].join(',');

export async function searchPlacesByText(params: {
  query: string;
  latitude?: number;
  longitude?: number;
  radiusMeters?: number;
  maxResults?: number;
  languageCode?: string;
}): Promise<VerifiedPlace[]> {
  const apiKey = getServerMapsApiKey();
  const trimmed = params.query.trim();
  if (!trimmed) return [];

  const body: Record<string, unknown> = {
    textQuery: trimmed,
    maxResultCount: Math.min(12, Math.max(1, params.maxResults ?? 8)),
    languageCode: params.languageCode || 'en',
  };

  if (typeof params.latitude === 'number' && typeof params.longitude === 'number') {
    body['locationBias'] = {
      circle: {
        center: {
          latitude: params.latitude,
          longitude: params.longitude,
        },
        radius: Math.min(50000, Math.max(500, params.radiusMeters ?? 15000)),
      },
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': PLACES_FIELD_MASK,
        Referer: getRefererHeader(),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw await parseGoogleError(res, 'Places search failed.');
    }

    const data = (await res.json()) as { places?: RawGooglePlace[] };
    const refPoint =
      typeof params.latitude === 'number' && typeof params.longitude === 'number'
        ? { lat: params.latitude, lng: params.longitude }
        : undefined;

    return (data.places ?? [])
      .map((p) => mapRawPlace(p, refPoint))
      .filter((p): p is VerifiedPlace => p !== null);
  } catch (err) {
    if (err instanceof MapsApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new MapsApiError('Places search timed out. Please try again.', 504, false);
    }
    throw new MapsApiError(
      err instanceof Error ? err.message : 'Unable to reach Google Places API.',
      502,
      false,
    );
  } finally {
    clearTimeout(timer);
  }
}

export const NEARBY_CATEGORY_TYPES: Record<string, string[]> = {
  restaurants: ['restaurant', 'indian_restaurant', 'fast_food_restaurant'],
  hospitals: ['hospital', 'medical_lab', 'doctor'],
  education: ['university', 'school', 'secondary_school', 'primary_school'],
  cafes: ['cafe', 'coffee_shop', 'bakery'],
  pharmacies: ['pharmacy', 'drugstore'],
  parks: ['park', 'tourist_attraction'],
  transit: ['transit_station', 'subway_station', 'train_station', 'bus_station'],
  atms: ['atm', 'bank'],
  hotels: ['hotel', 'lodging'],
};

export async function searchNearbyPlaces(params: {
  latitude: number;
  longitude: number;
  category?: string;
  includedTypes?: string[];
  radiusMeters?: number;
  maxResults?: number;
  languageCode?: string;
}): Promise<VerifiedPlace[]> {
  const apiKey = getServerMapsApiKey();
  const normalizedCat = (params.category || '').toLowerCase().trim();
  const types =
    params.includedTypes && params.includedTypes.length > 0
      ? params.includedTypes
      : NEARBY_CATEGORY_TYPES[normalizedCat] || ['restaurant', 'cafe', 'hospital', 'park'];

  const body = {
    includedTypes: types,
    maxResultCount: Math.min(12, Math.max(1, params.maxResults ?? 8)),
    rankPreference: 'DISTANCE',
    languageCode: params.languageCode || 'en',
    locationRestriction: {
      circle: {
        center: {
          latitude: params.latitude,
          longitude: params.longitude,
        },
        radius: Math.min(50000, Math.max(500, params.radiusMeters ?? 5000)),
      },
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': PLACES_FIELD_MASK,
        Referer: getRefererHeader(),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw await parseGoogleError(res, 'Nearby places search failed.');
    }

    const data = (await res.json()) as { places?: RawGooglePlace[] };
    const refPoint = { lat: params.latitude, lng: params.longitude };

    return (data.places ?? [])
      .map((p) => mapRawPlace(p, refPoint))
      .filter((p): p is VerifiedPlace => p !== null);
  } catch (err) {
    if (err instanceof MapsApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new MapsApiError('Nearby places search timed out. Please try again.', 504, false);
    }
    throw new MapsApiError(
      err instanceof Error ? err.message : 'Unable to reach Google Places API.',
      502,
      false,
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function computeDirections(params: {
  origin: { lat: number; lng: number; label?: string } | string;
  destination: { lat: number; lng: number; label?: string } | string;
  travelMode?: 'DRIVE' | 'WALK' | 'TRANSIT' | 'TWO_WHEELER';
  languageCode?: string;
}): Promise<VerifiedRoute> {
  const apiKey = getServerMapsApiKey();
  const travelMode = params.travelMode || 'DRIVE';

  let originCoords: { lat: number; lng: number };
  let originLabel: string;
  if (typeof params.origin === 'string') {
    const found = await searchPlacesByText({ query: params.origin, maxResults: 1 });
    if (found.length === 0) {
      throw new MapsApiError(`Could not find origin location "${params.origin}".`, 404, false);
    }
    originCoords = found[0].location;
    originLabel = found[0].name;
  } else {
    originCoords = { lat: params.origin.lat, lng: params.origin.lng };
    originLabel = params.origin.label || `${originCoords.lat.toFixed(4)}, ${originCoords.lng.toFixed(4)}`;
  }

  let destCoords: { lat: number; lng: number };
  let destLabel: string;
  if (typeof params.destination === 'string') {
    const found = await searchPlacesByText({
      query: params.destination,
      latitude: originCoords.lat,
      longitude: originCoords.lng,
      maxResults: 1,
    });
    if (found.length === 0) {
      throw new MapsApiError(`Could not find destination "${params.destination}".`, 404, false);
    }
    destCoords = found[0].location;
    destLabel = found[0].name;
  } else {
    destCoords = { lat: params.destination.lat, lng: params.destination.lng };
    destLabel = params.destination.label || `${destCoords.lat.toFixed(4)}, ${destCoords.lng.toFixed(4)}`;
  }

  const routeBody: Record<string, unknown> = {
    origin: {
      location: {
        latLng: { latitude: originCoords.lat, longitude: originCoords.lng },
      },
    },
    destination: {
      location: {
        latLng: { latitude: destCoords.lat, longitude: destCoords.lng },
      },
    },
    travelMode,
    languageCode: params.languageCode || 'en-US',
    units: 'METRIC',
  };

  if (travelMode === 'DRIVE' || travelMode === 'TWO_WHEELER') {
    routeBody['routingPreference'] = 'TRAFFIC_AWARE';
  }

  const fieldMask = [
    'routes.distanceMeters',
    'routes.duration',
    'routes.polyline.encodedPolyline',
    'routes.legs.steps.navigationInstruction',
    'routes.legs.steps.distanceMeters',
    'routes.legs.steps.staticDuration',
  ].join(',');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': fieldMask,
        Referer: getRefererHeader(),
      },
      body: JSON.stringify(routeBody),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw await parseGoogleError(res, 'Route calculation failed.');
    }

    const data = (await res.json()) as {
      routes?: Array<{
        distanceMeters?: number;
        duration?: string;
        polyline?: { encodedPolyline?: string };
        legs?: Array<{
          steps?: Array<{
            distanceMeters?: number;
            staticDuration?: string;
            navigationInstruction?: {
              instructions?: string;
              maneuver?: string;
            };
          }>;
        }>;
      }>;
    };

    const first = data.routes?.[0];
    if (!first) {
      throw new MapsApiError(
        `No ${travelMode.toLowerCase()} route was found between ${originLabel} and ${destLabel}.`,
        404,
        false,
      );
    }

    const distanceMeters = first.distanceMeters ?? 0;
    const durationSec = parseDurationSec(first.duration);
    const encoded = first.polyline?.encodedPolyline || '';
    const path = encoded ? decodeEncodedPolyline(encoded) : [originCoords, destCoords];
    const steps: RouteStep[] = (first.legs?.[0]?.steps ?? [])
      .filter((s) => Boolean(s.navigationInstruction?.instructions))
      .slice(0, 25)
      .map((s) => ({
        instruction: s.navigationInstruction?.instructions || '',
        maneuver: s.navigationInstruction?.maneuver || 'STRAIGHT',
        distanceMeters: s.distanceMeters ?? 0,
        durationSec: parseDurationSec(s.staticDuration),
      }));

    const modeParam =
      travelMode === 'WALK'
        ? 'walking'
        : travelMode === 'TRANSIT'
          ? 'transit'
          : 'driving';
    const googleMapsDirectionsUrl = `https://www.google.com/maps/dir/?api=1&origin=${originCoords.lat},${originCoords.lng}&destination=${destCoords.lat},${destCoords.lng}&travelmode=${modeParam}`;

    return {
      originLabel,
      destinationLabel: destLabel,
      origin: originCoords,
      destination: destCoords,
      travelMode,
      distanceMeters,
      distanceText: formatDistance(distanceMeters),
      durationSec,
      durationText: formatDuration(durationSec),
      path,
      steps,
      googleMapsDirectionsUrl,
    };
  } catch (err) {
    if (err instanceof MapsApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new MapsApiError('Route calculation timed out. Please try again.', 504, false);
    }
    throw new MapsApiError(
      err instanceof Error ? err.message : 'Unable to reach Google Routes API.',
      502,
      false,
    );
  } finally {
    clearTimeout(timer);
  }
}
