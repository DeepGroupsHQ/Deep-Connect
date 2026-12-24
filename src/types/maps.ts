export interface MapPlaceItem {
  id: string;
  name: string;
  address: string;
  location: { lat: number; lng: number };
  rating?: number | null;
  userRatingCount?: number | null;
  category?: string | null;
  openNow?: boolean | null;
  googleMapsUri?: string | null;
  phoneNumber?: string | null;
  websiteUri?: string | null;
  distanceKm?: number | null;
}

export interface MapRouteStep {
  instruction: string;
  maneuver: string;
  distanceMeters: number;
  durationSec: number;
}

export interface MapRouteItem {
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
  steps: MapRouteStep[];
  googleMapsDirectionsUrl: string;
}

export interface MapFocusPayload {
  places?: MapPlaceItem[];
  selectedPlaceId?: string;
  route?: MapRouteItem | null;
  timestamp: number;
}
