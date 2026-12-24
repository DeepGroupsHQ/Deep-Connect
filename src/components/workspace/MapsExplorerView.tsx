/// <reference types="google.maps" />
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  Box,
  Compass,
  ExternalLink,
  Globe,
  GraduationCap,
  HeartPulse,
  Layers,
  Loader2,
  LocateFixed,
  MapPin,
  Minus,
  Navigation,
  Phone,
  Plus,
  RotateCcw,
  RotateCw,
  Route,
  Search,
  Sparkles,
  Star,
  Trees,
  TrainFront,
  Utensils,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { MapFocusPayload, MapPlaceItem, MapRouteItem } from '../../types/maps.ts';

const DEFAULT_CENTER = { lat: 17.385, lng: 78.4867 }; // Hyderabad default landmark view

const NEARBY_CATEGORIES = [
  { id: 'restaurants', label: 'Restaurants', icon: Utensils },
  { id: 'hospitals', label: 'Hospitals', icon: HeartPulse },
  { id: 'education', label: 'Schools & Colleges', icon: GraduationCap },
  { id: 'cafes', label: 'Cafes', icon: Sparkles },
  { id: 'parks', label: 'Parks', icon: Trees },
  { id: 'transit', label: 'Transit', icon: TrainFront },
] as const;

type Map3DMode = 'HYBRID' | 'SATELLITE' | 'ROADMAP';

function checkAndDispatchGmpQuotaError(err: unknown) {
  const text = err instanceof Error ? err.message : String(err);
  if (
    text.includes('429') ||
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('OVER_QUERY_LIMIT') ||
    text.toLowerCase().includes('quota')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

function detectWebGL2(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// 3D Photorealistic Map Canvas (Google Maps JavaScript API `maps3d` library)
// Mounted imperatively per CF8 with internalUsageAttributionIds compliance
// ---------------------------------------------------------------------------
interface Map3DCanvasProps {
  center: { lat: number; lng: number };
  range: number;
  tilt: number;
  heading: number;
  mode: Map3DMode;
  pins: MapPlaceItem[];
  selectedPinId: string | null;
  userLocation: { lat: number; lng: number } | null;
  activeRoute: MapRouteItem | null;
  flyCommand: {
    lat: number;
    lng: number;
    range?: number;
    tilt?: number;
    heading?: number;
    orbit?: boolean;
    seq: number;
  } | null;
  onSelectPin: (id: string) => void;
  onCameraSync: (cam: {
    lat: number;
    lng: number;
    range: number;
    tilt: number;
    heading: number;
  }) => void;
  onFallback2D: (reason: string) => void;
}

const Map3DCanvas: React.FC<Map3DCanvasProps> = ({
  center,
  range,
  tilt,
  heading,
  mode,
  pins,
  selectedPinId,
  userLocation,
  activeRoute,
  flyCommand,
  onSelectPin,
  onCameraSync,
  onFallback2D,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const map3dRef = useRef<HTMLElement | null>(null);
  const overlaysRef = useRef<HTMLElement[]>([]);
  const maps3dLib = useMapsLibrary('maps3d');
  const markerLib = useMapsLibrary('marker');
  const [sceneReady, setSceneReady] = useState(false);

  // Mount <gmp-map-3d> imperatively once maps3d library is loaded
  useEffect(() => {
    if (!maps3dLib || !containerRef.current) return;
    const container = containerRef.current;

    let disposed = false;
    try {
      const Map3DElementCtor = (maps3dLib as unknown as {
        Map3DElement?: new (opts: Record<string, unknown>) => HTMLElement;
      }).Map3DElement;

      if (!Map3DElementCtor) {
        onFallback2D('3D Maps library is unavailable in this browser session.');
        return;
      }

      const mapEl = new Map3DElementCtor({
        center: { lat: center.lat, lng: center.lng, altitude: 0 },
        range,
        tilt,
        heading,
        mode,
        gestureHandling: 'GREEDY',
        defaultUIHidden: true,
        internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
      });

      mapEl.style.width = '100%';
      mapEl.style.height = '100%';
      mapEl.style.display = 'block';

      const handleSteady = () => {
        if (!disposed) setSceneReady(true);
      };

      const handleError = (ev: Event) => {
        if (disposed) return;
        const detail = (ev as CustomEvent).detail;
        checkAndDispatchGmpQuotaError(detail ?? '3D map error');
        onFallback2D('Switched to 2D Interactive Map because WebGL2 3D tiles could not initialize.');
      };

      const syncCam = () => {
        if (disposed) return;
        const m = mapEl as unknown as {
          center?: { lat: number; lng: number };
          range?: number;
          tilt?: number;
          heading?: number;
        };
        if (m.center && typeof m.center.lat === 'number' && typeof m.center.lng === 'number') {
          onCameraSync({
            lat: m.center.lat,
            lng: m.center.lng,
            range: typeof m.range === 'number' ? m.range : range,
            tilt: typeof m.tilt === 'number' ? m.tilt : tilt,
            heading: typeof m.heading === 'number' ? m.heading : heading,
          });
        }
      };

      mapEl.addEventListener('gmp-steadystate', handleSteady);
      mapEl.addEventListener('gmp-error', handleError);
      mapEl.addEventListener('gmp-centerchange', syncCam);

      container.innerHTML = '';
      container.appendChild(mapEl);
      map3dRef.current = mapEl;

      // Fallback readiness timeout so spinner never hangs
      const readyTimer = window.setTimeout(() => {
        if (!disposed) setSceneReady(true);
      }, 2200);

      return () => {
        disposed = true;
        window.clearTimeout(readyTimer);
        mapEl.removeEventListener('gmp-steadystate', handleSteady);
        mapEl.removeEventListener('gmp-error', handleError);
        mapEl.removeEventListener('gmp-centerchange', syncCam);
        overlaysRef.current = [];
        map3dRef.current = null;
        container.innerHTML = '';
      };
    } catch (err) {
      checkAndDispatchGmpQuotaError(err);
      onFallback2D('Switched to 2D Interactive Map due to 3D rendering error.');
      return;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maps3dLib]);

  // Sync 3D map mode (HYBRID / SATELLITE / ROADMAP)
  useEffect(() => {
    const el = map3dRef.current as unknown as { mode?: string } | null;
    if (el) {
      el.mode = mode;
    }
  }, [mode]);

  // Execute smooth camera fly-to / 360 orbit commands
  useEffect(() => {
    if (!flyCommand || !map3dRef.current) return;
    const el = map3dRef.current as unknown as {
      center?: { lat: number; lng: number; altitude: number };
      range?: number;
      tilt?: number;
      heading?: number;
      flyCameraTo?: (opts: Record<string, unknown>) => void;
      flyCameraAround?: (opts: Record<string, unknown>) => void;
      stopCameraAnimation?: () => void;
    };

    const targetCamera = {
      center: { lat: flyCommand.lat, lng: flyCommand.lng, altitude: 0 },
      range: flyCommand.range ?? range,
      tilt: flyCommand.tilt ?? tilt,
      heading: flyCommand.heading ?? heading,
    };

    try {
      el.stopCameraAnimation?.();
      if (flyCommand.orbit && typeof el.flyCameraAround === 'function') {
        el.flyCameraAround({
          camera: targetCamera,
          durationMillis: 12000,
          rounds: 1,
        });
      } else if (typeof el.flyCameraTo === 'function') {
        el.flyCameraTo({
          endCamera: targetCamera,
          durationMillis: 1100,
        });
      } else {
        el.center = targetCamera.center;
        el.range = targetCamera.range;
        el.tilt = targetCamera.tilt;
        el.heading = targetCamera.heading;
      }
    } catch {
      // Fallback direct property assignment
      el.center = targetCamera.center;
      el.range = targetCamera.range;
      el.tilt = targetCamera.tilt;
      el.heading = targetCamera.heading;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flyCommand]);

  // Render 3D markers and 3D route polyline
  useEffect(() => {
    const mapEl = map3dRef.current;
    if (!mapEl || !maps3dLib) return;

    // Remove previous overlays
    for (const old of overlaysRef.current) {
      old.remove();
    }
    overlaysRef.current = [];

    const lib3d = maps3dLib as unknown as {
      Marker3DInteractiveElement?: new (opts: Record<string, unknown>) => HTMLElement;
      Marker3DElement?: new (opts: Record<string, unknown>) => HTMLElement;
      Polyline3DElement?: new (opts: Record<string, unknown>) => HTMLElement;
    };
    const PinElementCtor = (markerLib as unknown as {
      PinElement?: new (opts: Record<string, unknown>) => HTMLElement;
    })?.PinElement;

    const MarkerCtor = lib3d.Marker3DInteractiveElement || lib3d.Marker3DElement;

    // User GPS marker
    if (userLocation && MarkerCtor) {
      try {
        const userMarker = new MarkerCtor({
          position: { lat: userLocation.lat, lng: userLocation.lng, altitude: 18 },
          title: 'Your Current Location',
          altitudeMode: 'RELATIVE_TO_GROUND',
          extruded: true,
        });
        if (PinElementCtor) {
          const pinEl = new PinElementCtor({
            background: '#10B981',
            borderColor: '#FFFFFF',
            glyphColor: '#FFFFFF',
            scale: 1.15,
          });
          userMarker.append(pinEl);
        }
        mapEl.append(userMarker);
        overlaysRef.current.push(userMarker);
      } catch {
        // ignore marker render error
      }
    }

    // Verified place markers
    if (MarkerCtor) {
      pins.forEach((pin, idx) => {
        try {
          const isSelected = pin.id === selectedPinId;
          const m = new MarkerCtor({
            position: {
              lat: pin.location.lat,
              lng: pin.location.lng,
              altitude: isSelected ? 35 : 15,
            },
            title: pin.name,
            label: isSelected ? pin.name.slice(0, 26) : undefined,
            altitudeMode: 'RELATIVE_TO_GROUND',
            extruded: true,
          });
          if (PinElementCtor) {
            const pinEl = new PinElementCtor({
              background: isSelected ? '#111115' : '#4338CA',
              borderColor: '#FFFFFF',
              glyphColor: '#FFFFFF',
              glyphText: String(idx + 1),
              scale: isSelected ? 1.3 : 1.05,
            });
            m.append(pinEl);
          }
          m.addEventListener('gmp-click', () => onSelectPin(pin.id));
          m.addEventListener('click', () => onSelectPin(pin.id));
          mapEl.append(m);
          overlaysRef.current.push(m);
        } catch {
          // ignore individual marker issue
        }
      });
    }

    // 3D Route Polyline
    if (activeRoute && activeRoute.path.length > 1 && lib3d.Polyline3DElement) {
      try {
        const poly = new lib3d.Polyline3DElement({
          coordinates: activeRoute.path.map((pt) => ({
            lat: pt.lat,
            lng: pt.lng,
            altitude: 12,
          })),
          strokeColor: '#4338CA',
          outerColor: '#FFFFFF',
          outerWidth: 0.25,
          strokeWidth: 9,
          altitudeMode: 'CLAMP_TO_GROUND',
          drawsOccludedSegments: true,
        });
        mapEl.append(poly);
        overlaysRef.current.push(poly);
      } catch {
        // ignore polyline error
      }
    }
  }, [maps3dLib, markerLib, pins, selectedPinId, userLocation, activeRoute, onSelectPin]);

  return (
    <div className="relative w-full h-full bg-[#09090B]">
      <div ref={containerRef} className="w-full h-full" />
      {!sceneReady && (
        <div className="absolute inset-0 bg-[#09090B]/75 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-white pointer-events-none z-10">
          <Loader2 className="w-6 h-6 animate-spin text-[#38BDF8]" />
          <p className="text-xs font-semibold">Loading Google 3D Maps...</p>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2D Interactive Fallback / Alternate Map View (@vis.gl/react-google-maps)
// ---------------------------------------------------------------------------
const SelectedPlaceMarker2D: React.FC<{
  pin: MapPlaceItem;
  index: number;
  isSelected: boolean;
  onSelect: () => void;
  onClose: () => void;
  onRouteTo: (pin: MapPlaceItem) => void;
}> = ({ pin, index, isSelected, onSelect, onClose, onRouteTo }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={pin.location}
        title={pin.name}
        onClick={onSelect}
      >
        <Pin
          background={isSelected ? '#111115' : '#4338CA'}
          borderColor="#FFFFFF"
          glyphColor="#FFFFFF"
          glyphText={String(index + 1)}
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={270}>
          <div className="p-1 space-y-1.5 text-slate-900">
            <h4 className="text-xs font-bold">{pin.name}</h4>
            {pin.address && <p className="text-[11px] text-slate-600">{pin.address}</p>}
            {typeof pin.rating === 'number' && (
              <p className="text-[11px] font-semibold text-amber-600">
                ★ {pin.rating.toFixed(1)}
                {pin.userRatingCount ? ` (${pin.userRatingCount})` : ''}
              </p>
            )}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onRouteTo(pin)}
                className="px-2.5 py-1 rounded bg-[#4338CA] text-white text-[11px] font-semibold cursor-pointer"
              >
                Directions
              </button>
              {pin.googleMapsUri && (
                <a
                  href={pin.googleMapsUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-[#4338CA] underline"
                >
                  Open in Maps
                </a>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

const Map2DCanvas: React.FC<{
  center: { lat: number; lng: number };
  zoom: number;
  pins: MapPlaceItem[];
  selectedPinId: string | null;
  userLocation: { lat: number; lng: number } | null;
  activeRoute: MapRouteItem | null;
  flyCommand: { lat: number; lng: number; zoom?: number; seq: number } | null;
  onSelectPin: (id: string | null) => void;
  onRouteTo: (pin: MapPlaceItem) => void;
  onCameraChange: (center: { lat: number; lng: number }, zoom: number) => void;
}> = ({
  center,
  zoom,
  pins,
  selectedPinId,
  userLocation,
  activeRoute,
  flyCommand,
  onSelectPin,
  onRouteTo,
  onCameraChange,
}) => {
  const map = useMap();
  const routePolylineRef = useRef<google.maps.Polyline | null>(null);

  useEffect(() => {
    if (!map || !flyCommand) return;
    map.panTo({ lat: flyCommand.lat, lng: flyCommand.lng });
    if (typeof flyCommand.zoom === 'number') {
      map.setZoom(flyCommand.zoom);
    }
  }, [map, flyCommand]);

  useEffect(() => {
    if (!map) return;
    if (routePolylineRef.current) {
      routePolylineRef.current.setMap(null);
      routePolylineRef.current = null;
    }
    if (activeRoute && activeRoute.path.length > 1) {
      routePolylineRef.current = new google.maps.Polyline({
        path: activeRoute.path,
        map,
        strokeColor: '#4338CA',
        strokeOpacity: 0.92,
        strokeWeight: 5,
      });
      const bounds = new google.maps.LatLngBounds();
      activeRoute.path.forEach((pt) => bounds.extend(pt));
      map.fitBounds(bounds, 56);
    }
    return () => {
      if (routePolylineRef.current) {
        routePolylineRef.current.setMap(null);
        routePolylineRef.current = null;
      }
    };
  }, [map, activeRoute]);

  return (
    <GoogleMap
      mapId="DEMO_MAP_ID"
      defaultCenter={center}
      defaultZoom={zoom}
      gestureHandling="greedy"
      disableDefaultUI
      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
      onCameraChanged={(ev) => {
        if (ev.detail.center) {
          onCameraChange(ev.detail.center, ev.detail.zoom ?? zoom);
        }
      }}
      className="w-full h-full"
    >
      {userLocation && (
        <AdvancedMarker position={userLocation} title="Your Location">
          <div className="w-4 h-4 rounded-full bg-emerald-500 border-2 border-white shadow-md" />
        </AdvancedMarker>
      )}
      {pins.map((pin, idx) => (
        <SelectedPlaceMarker2D
          key={pin.id}
          pin={pin}
          index={idx}
          isSelected={selectedPinId === pin.id}
          onSelect={() => onSelectPin(pin.id)}
          onClose={() => onSelectPin(null)}
          onRouteTo={onRouteTo}
        />
      ))}
    </GoogleMap>
  );
};

// ---------------------------------------------------------------------------
// Main 3D Maps Explorer Shell
// ---------------------------------------------------------------------------
interface MapsExplorerInnerProps {
  focusPayload?: MapFocusPayload | null;
}

const MapsExplorerInner: React.FC<MapsExplorerInnerProps> = ({ focusPayload }) => {
  const placesLib = useMapsLibrary('places');

  const [viewDimension, setViewDimension] = useState<'3d' | '2d'>(() =>
    detectWebGL2() ? '3d' : '2d',
  );
  const [map3dMode, setMap3dMode] = useState<Map3DMode>('HYBRID');
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const [cameraCenter, setCameraCenter] = useState(DEFAULT_CENTER);
  const [cameraRange, setCameraRange] = useState(4200);
  const [cameraTilt, setCameraTilt] = useState(60);
  const [cameraHeading, setCameraHeading] = useState(20);
  const [zoom2d, setZoom2d] = useState(12);

  const [fly3d, setFly3d] = useState<{
    lat: number;
    lng: number;
    range?: number;
    tilt?: number;
    heading?: number;
    orbit?: boolean;
    seq: number;
  } | null>(null);
  const [fly2d, setFly2d] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    seq: number;
  } | null>(null);

  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [activeNearbyCat, setActiveNearbyCat] = useState<string | null>(null);

  const [pins, setPins] = useState<MapPlaceItem[]>([]);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

  // Directions state
  const [showDirectionsPanel, setShowDirectionsPanel] = useState(false);
  const [routeOriginInput, setRouteOriginInput] = useState('');
  const [routeDestInput, setRouteDestInput] = useState('');
  const [travelMode, setTravelMode] = useState<'DRIVE' | 'WALK' | 'TRANSIT'>('DRIVE');
  const [activeRoute, setActiveRoute] = useState<MapRouteItem | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Built-in AI Maps Assistant
  const [mapsAiPrompt, setMapsAiPrompt] = useState('');
  const [mapsAiLoading, setMapsAiLoading] = useState(false);
  const [mapsAiAnswer, setMapsAiAnswer] = useState('');
  const [mapsAiError, setMapsAiError] = useState<string | null>(null);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedQueryRef = useRef<string | null>(null);
  const seqRef = useRef(1);

  const selectedPin = useMemo(
    () => pins.find((p) => p.id === selectedPinId) ?? null,
    [pins, selectedPinId],
  );

  const flyTo = useCallback(
    (
      lat: number,
      lng: number,
      opts?: { range?: number; tilt?: number; heading?: number; zoom?: number; orbit?: boolean },
    ) => {
      seqRef.current += 1;
      const nextRange = opts?.range ?? 1100;
      const nextTilt = opts?.tilt ?? cameraTilt;
      const nextHeading = opts?.heading ?? cameraHeading;
      setCameraCenter({ lat, lng });
      setCameraRange(nextRange);
      setCameraTilt(nextTilt);
      setCameraHeading(nextHeading);
      setFly3d({
        lat,
        lng,
        range: nextRange,
        tilt: nextTilt,
        heading: nextHeading,
        orbit: opts?.orbit,
        seq: seqRef.current,
      });
      const nextZoom = opts?.zoom ?? 15;
      setZoom2d(nextZoom);
      setFly2d({ lat, lng, zoom: nextZoom, seq: seqRef.current });
    },
    [cameraHeading, cameraTilt],
  );

  // Apply AI Chat -> 3D Map focus handoff
  useEffect(() => {
    if (!focusPayload) return;
    if (focusPayload.places && focusPayload.places.length > 0) {
      setPins(focusPayload.places);
      const target =
        focusPayload.places.find((p) => p.id === focusPayload.selectedPlaceId) ||
        focusPayload.places[0];
      setSelectedPinId(target.id);
      flyTo(target.location.lat, target.location.lng, { range: 1100, tilt: 62, zoom: 15 });
    }
    if (focusPayload.route) {
      setActiveRoute(focusPayload.route);
      setShowDirectionsPanel(true);
      setRouteOriginInput(focusPayload.route.originLabel);
      setRouteDestInput(focusPayload.route.destinationLabel);
      const midLat = (focusPayload.route.origin.lat + focusPayload.route.destination.lat) / 2;
      const midLng = (focusPayload.route.origin.lng + focusPayload.route.destination.lng) / 2;
      const estRange = Math.max(1800, Math.min(40000, focusPayload.route.distanceMeters * 1.6));
      flyTo(midLat, midLng, { range: estRange, tilt: 52, zoom: 12 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusPayload?.timestamp]);

  // Debounced Places API (New) Autocomplete suggestions
  useEffect(() => {
    if (!placesLib) return;
    const trimmed = searchInput.trim();
    if (trimmed.length < 2) {
      lastFetchedQueryRef.current = null;
      setSuggestions([]);
      return;
    }
    if (lastFetchedQueryRef.current === trimmed) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedQueryRef.current = trimmed;
      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }
      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
      })
        .then((res: { suggestions: google.maps.places.AutocompleteSuggestion[] }) => {
          if (cancelled) return;
          setSuggestions(res.suggestions ?? []);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          checkAndDispatchGmpQuotaError(err);
          setSuggestions([]);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, searchInput]);

  // Submit full Places Text Search via secure server route
  const handleSubmitSearch = async (queryOverride?: string) => {
    const q = (queryOverride ?? searchInput).trim();
    if (!q || searchLoading) return;
    setSearchLoading(true);
    setSearchError(null);
    setSuggestions([]);
    setActiveNearbyCat(null);

    try {
      const data = await apiFetch<{ places: MapPlaceItem[] }>('/api/maps/search', {
        method: 'POST',
        body: JSON.stringify({
          query: q,
          latitude: userLocation?.lat ?? cameraCenter.lat,
          longitude: userLocation?.lng ?? cameraCenter.lng,
          maxResults: 10,
        }),
      });

      const found = data.places ?? [];
      if (found.length === 0) {
        setSearchError(`No locations found for "${q}". Try a city, landmark, or full address.`);
        return;
      }

      setPins(found);
      setSelectedPinId(found[0].id);
      flyTo(found[0].location.lat, found[0].location.lng, {
        range: found.length === 1 ? 1200 : 3200,
        tilt: 60,
        zoom: found.length === 1 ? 15 : 13,
      });
    } catch (err) {
      checkAndDispatchGmpQuotaError(err);
      setSearchError(err instanceof Error ? err.message : 'Unable to search places.');
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSelectSuggestion = async (
    suggestion: google.maps.places.AutocompleteSuggestion,
  ) => {
    const predText = suggestion.placePrediction?.text?.text || '';
    if (!placesLib || !suggestion.placePrediction) {
      if (predText) {
        setSearchInput(predText);
        void handleSubmitSearch(predText);
      }
      return;
    }

    setSearchLoading(true);
    setSearchError(null);
    setSuggestions([]);
    setSearchInput(predText);

    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location', 'rating', 'googleMapsURI'],
      });
      sessionTokenRef.current = null;

      const loc = place.location;
      if (!loc) {
        void handleSubmitSearch(predText);
        return;
      }
      const coords = { lat: loc.lat(), lng: loc.lng() };
      const pin: MapPlaceItem = {
        id: place.id || `place_${Date.now()}`,
        name: place.displayName || predText || 'Selected Place',
        address: place.formattedAddress || '',
        location: coords,
        rating: typeof place.rating === 'number' ? place.rating : null,
        googleMapsUri: place.googleMapsURI || null,
      };
      setPins((prev) => [pin, ...prev.filter((p) => p.id !== pin.id).slice(0, 11)]);
      setSelectedPinId(pin.id);
      flyTo(coords.lat, coords.lng, { range: 1100, tilt: 62, zoom: 15 });
    } catch (err) {
      checkAndDispatchGmpQuotaError(err);
      if (predText) {
        void handleSubmitSearch(predText);
      } else {
        setSearchError(err instanceof Error ? err.message : 'Unable to load place details.');
      }
    } finally {
      setSearchLoading(false);
    }
  };

  // Nearby Places Search around GPS or current 3D map center
  const handleNearbyCategory = async (categoryId: string) => {
    setActiveNearbyCat(categoryId);
    setSearchLoading(true);
    setSearchError(null);
    setSuggestions([]);

    const anchor = userLocation || cameraCenter;
    try {
      const data = await apiFetch<{ places: MapPlaceItem[] }>('/api/maps/nearby', {
        method: 'POST',
        body: JSON.stringify({
          latitude: anchor.lat,
          longitude: anchor.lng,
          category: categoryId,
          radiusMeters: 6000,
          maxResults: 10,
        }),
      });
      const found = data.places ?? [];
      if (found.length === 0) {
        setSearchError(`No nearby ${categoryId} found within 6 km of this area.`);
        return;
      }
      setPins(found);
      setSelectedPinId(found[0].id);
      flyTo(found[0].location.lat, found[0].location.lng, {
        range: 2400,
        tilt: 58,
        zoom: 14,
      });
    } catch (err) {
      checkAndDispatchGmpQuotaError(err);
      setSearchError(err instanceof Error ? err.message : 'Unable to find nearby places.');
    } finally {
      setSearchLoading(false);
    }
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setLocationNotice(
        'Location services are not supported in this browser. Search any city or address manually above.',
      );
      return;
    }
    setLocating(true);
    setLocationNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(coords);
        setLocating(false);
        flyTo(coords.lat, coords.lng, { range: 1400, tilt: 60, zoom: 15 });
      },
      (geoErr) => {
        setLocating(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setLocationNotice(
            'Location permission was denied. Allow location access in your browser settings or search any city above.',
          );
        } else {
          setLocationNotice(
            'Current location is currently unavailable. You can still explore any city or place in 3D.',
          );
        }
      },
      { enableHighAccuracy: false, timeout: 7000, maximumAge: 60000 },
    );
  };

  // Compute live directions via server Routes API
  const handleCalculateDirections = async (overrideDest?: MapPlaceItem) => {
    const destValue: MapPlaceItem | string = overrideDest ?? routeDestInput.trim();
    if (!destValue) {
      setRouteError('Please enter or select a destination.');
      return;
    }

    setShowDirectionsPanel(true);
    setRouteLoading(true);
    setRouteError(null);
    if (overrideDest) {
      setRouteDestInput(overrideDest.name);
    }

    const originText = routeOriginInput.trim();
    const originPayload = originText
      ? originText
      : userLocation
        ? { lat: userLocation.lat, lng: userLocation.lng, label: 'Your Location' }
        : { lat: cameraCenter.lat, lng: cameraCenter.lng, label: 'Map Center' };

    const destPayload =
      typeof destValue === 'string'
        ? destValue
        : { lat: destValue.location.lat, lng: destValue.location.lng, label: destValue.name };

    try {
      const data = await apiFetch<{ route: MapRouteItem }>('/api/maps/routes', {
        method: 'POST',
        body: JSON.stringify({
          origin: originPayload,
          destination: destPayload,
          travelMode,
        }),
      });
      setActiveRoute(data.route);
      const midLat = (data.route.origin.lat + data.route.destination.lat) / 2;
      const midLng = (data.route.origin.lng + data.route.destination.lng) / 2;
      const estRange = Math.max(1800, Math.min(45000, data.route.distanceMeters * 1.6));
      flyTo(midLat, midLng, { range: estRange, tilt: 52, zoom: 13 });
    } catch (err) {
      checkAndDispatchGmpQuotaError(err);
      setRouteError(err instanceof Error ? err.message : 'Unable to compute route directions.');
    } finally {
      setRouteLoading(false);
    }
  };

  // Embedded AI Maps query (uses real Places + Routes tools on server!)
  const handleAskMapsAi = async () => {
    const trimmed = mapsAiPrompt.trim();
    if (!trimmed || mapsAiLoading) return;
    setMapsAiLoading(true);
    setMapsAiError(null);
    setMapsAiAnswer('');

    try {
      const data = await apiFetch<{
        reply: string;
        places?: MapPlaceItem[];
        route?: MapRouteItem | null;
      }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          groundingMode: 'maps',
          userLocation: {
            latitude: userLocation?.lat ?? cameraCenter.lat,
            longitude: userLocation?.lng ?? cameraCenter.lng,
          },
          history: [{ role: 'user', text: trimmed }],
        }),
      });
      setMapsAiAnswer(data?.reply || '');
      if (Array.isArray(data?.places) && data.places.length > 0) {
        setPins(data.places);
        setSelectedPinId(data.places[0].id);
        flyTo(data.places[0].location.lat, data.places[0].location.lng, {
          range: 2200,
          tilt: 60,
          zoom: 14,
        });
      }
      if (data.route) {
        setActiveRoute(data.route);
        setShowDirectionsPanel(true);
      }
    } catch (err) {
      setMapsAiError(err instanceof Error ? err.message : 'AI Maps query failed.');
    } finally {
      setMapsAiLoading(false);
    }
  };

  // Camera zoom, tilt, rotate, orbit handlers
  const handleZoomIn = () => {
    if (viewDimension === '3d') {
      const nextRange = Math.max(200, Math.round(cameraRange * 0.58));
      flyTo(cameraCenter.lat, cameraCenter.lng, { range: nextRange });
    } else {
      const nextZ = Math.min(20, zoom2d + 1);
      flyTo(cameraCenter.lat, cameraCenter.lng, { zoom: nextZ });
    }
  };

  const handleZoomOut = () => {
    if (viewDimension === '3d') {
      const nextRange = Math.min(2000000, Math.round(cameraRange * 1.65));
      flyTo(cameraCenter.lat, cameraCenter.lng, { range: nextRange });
    } else {
      const nextZ = Math.max(2, zoom2d - 1);
      flyTo(cameraCenter.lat, cameraCenter.lng, { zoom: nextZ });
    }
  };

  const handleRotate = (delta: number) => {
    const nextHeading = (cameraHeading + delta + 360) % 360;
    flyTo(cameraCenter.lat, cameraCenter.lng, { range: cameraRange, heading: nextHeading });
  };

  const handleToggleTilt = () => {
    const nextTilt = cameraTilt >= 55 ? 25 : cameraTilt >= 20 ? 0 : 62;
    flyTo(cameraCenter.lat, cameraCenter.lng, { range: cameraRange, tilt: nextTilt });
  };

  const handleOrbitTour = () => {
    const target = selectedPin?.location ?? cameraCenter;
    flyTo(target.lat, target.lng, {
      range: Math.min(cameraRange, 1500),
      tilt: 65,
      orbit: true,
    });
  };

  return (
    <div className="h-full flex flex-col lg:flex-row overflow-hidden bg-white dark:bg-[#09090B]">
      {/* Left Explorer Control Sidebar */}
      <aside className="w-full lg:w-[400px] border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#111115] flex flex-col shrink-0 overflow-y-auto max-h-[48vh] lg:max-h-none">
        {/* Header & Search */}
        <div className="p-4 border-b border-slate-200 dark:border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#4338CA]" />
              Google 3D Maps Explorer
            </h2>
            <button
              type="button"
              onClick={handleLocateMe}
              disabled={locating}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-xs font-semibold text-[#4338CA] dark:text-blue-300 hover:bg-blue-100 cursor-pointer"
            >
              {locating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LocateFixed className="w-3.5 h-3.5" />
              )}
              My Location
            </button>
          </div>

          {locationNotice && (
            <div className="rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-2.5 text-[11px] text-amber-800 dark:text-amber-200 flex items-start justify-between gap-2">
              <span>{locationNotice}</span>
              <button
                type="button"
                onClick={() => setLocationNotice(null)}
                className="cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Search Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmitSearch();
            }}
            className="flex gap-1.5"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search cities, Hyderabad, hospitals, addresses..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#09090B] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#4338CA]"
              />
            </div>
            <button
              type="submit"
              disabled={!searchInput.trim() || searchLoading}
              className="px-3 py-2 rounded-lg bg-[#4338CA] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              {searchLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Search'}
            </button>
          </form>

          {/* Live Autocomplete Dropdown */}
          {suggestions.length > 0 && (
            <ul className="rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#09090B] divide-y divide-slate-100 dark:divide-white/5 shadow-md">
              {suggestions.map((sug, idx) => {
                const pred = sug.placePrediction;
                if (!pred) return null;
                return (
                  <li key={pred.placeId || idx}>
                    <button
                      type="button"
                      onClick={() => void handleSelectSuggestion(sug)}
                      className="w-full text-left px-3 py-2 text-xs text-slate-800 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-white/5 flex items-start gap-2 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#4338CA] shrink-0 mt-0.5" />
                      <span>{pred.text.text}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Nearby Discovery Category Buttons */}
          <div className="space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Nearby Places
            </p>
            <div className="flex flex-wrap gap-1.5">
              {NEARBY_CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const active = activeNearbyCat === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => void handleNearbyCategory(cat.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#4338CA] text-white border-[#4338CA]'
                        : 'bg-slate-50 dark:bg-[#09090B] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-[#4338CA]'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>

          {searchError && (
            <div className="rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 p-2.5 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{searchError}</span>
            </div>
          )}
        </div>

        {/* Directions Panel Toggle & Planner */}
        <div className="p-4 border-b border-slate-200 dark:border-white/10 space-y-2.5">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowDirectionsPanel((v) => !v)}
              className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Route className="w-3.5 h-3.5 text-[#4338CA]" />
              Directions &amp; 3D Route
            </button>
            {activeRoute && (
              <button
                type="button"
                onClick={() => setActiveRoute(null)}
                className="text-[11px] text-slate-500 hover:text-rose-500 cursor-pointer"
              >
                Clear Route
              </button>
            )}
          </div>

          {showDirectionsPanel && (
            <div className="space-y-2">
              <input
                type="text"
                value={routeOriginInput}
                onChange={(e) => setRouteOriginInput(e.target.value)}
                placeholder={
                  userLocation
                    ? 'Origin (blank = Your GPS Location)'
                    : 'Starting point (e.g., Charminar, Hyderabad)'
                }
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#09090B] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={routeDestInput}
                onChange={(e) => setRouteDestInput(e.target.value)}
                placeholder="Destination (e.g., HITEC City, Hyderabad)"
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#09090B] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
              />
              <div className="flex items-center justify-between gap-2">
                <div className="flex rounded-lg border border-slate-300 dark:border-white/15 overflow-hidden text-[11px]">
                  {(
                    [
                      { id: 'DRIVE', label: 'Drive' },
                      { id: 'WALK', label: 'Walk' },
                      { id: 'TRANSIT', label: 'Transit' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setTravelMode(m.id)}
                      className={`px-2.5 py-1 font-semibold cursor-pointer ${
                        travelMode === m.id
                          ? 'bg-[#4338CA] text-white'
                          : 'bg-white dark:bg-[#09090B] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!routeDestInput.trim() || routeLoading}
                  onClick={() => void handleCalculateDirections()}
                  className="px-3 py-1.5 rounded-lg bg-[#4338CA] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  {routeLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Get Route'}
                </button>
              </div>
            </div>
          )}

          {routeError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{routeError}</p>
          )}

          {activeRoute && (
            <div className="rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-400/25 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-blue-950 dark:text-blue-100">
                  {activeRoute.distanceText} · {activeRoute.durationText}
                </span>
                <a
                  href={activeRoute.googleMapsDirectionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4338CA] dark:text-blue-300 underline"
                >
                  Google Maps
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <p className="text-[11px] text-blue-900/80 dark:text-blue-200/80">
                {activeRoute.originLabel} → {activeRoute.destinationLabel}
              </p>
              {activeRoute.steps.length > 0 && (
                <ol className="max-h-36 overflow-y-auto space-y-1 pt-1.5 border-t border-blue-200/70 dark:border-blue-400/20 text-[11px] text-slate-700 dark:text-slate-200 list-decimal list-inside">
                  {activeRoute.steps.map((step, i) => (
                    <li key={i} className="leading-snug">
                      {step.instruction}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>

        {/* Selected Place Detail Card */}
        {selectedPin && (
          <div className="p-4 border-b border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#081224] space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  {selectedPin.name}
                </h3>
                {selectedPin.category && (
                  <p className="text-[10px] font-medium text-[#4338CA] dark:text-blue-300">
                    {selectedPin.category}
                  </p>
                )}
              </div>
              {typeof selectedPin.rating === 'number' && (
                <span className="inline-flex items-center gap-0.5 text-xs font-bold text-amber-600 dark:text-amber-400 shrink-0">
                  <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                  {selectedPin.rating.toFixed(1)}
                </span>
              )}
            </div>
            {selectedPin.address && (
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                {selectedPin.address}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
              {selectedPin.openNow !== null && selectedPin.openNow !== undefined && (
                <span
                  className={
                    selectedPin.openNow
                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                      : 'text-rose-600 dark:text-rose-400 font-semibold'
                  }
                >
                  {selectedPin.openNow ? 'Open Now' : 'Closed'}
                </span>
              )}
              {selectedPin.distanceKm !== null && selectedPin.distanceKm !== undefined && (
                <span>{selectedPin.distanceKm} km away</span>
              )}
              {selectedPin.phoneNumber && (
                <span className="inline-flex items-center gap-1">
                  <Phone className="w-3 h-3" />
                  {selectedPin.phoneNumber}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleCalculateDirections(selectedPin)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#4338CA] hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer"
              >
                <Navigation className="w-3 h-3" />
                Directions
              </button>
              {viewDimension === '3d' && (
                <button
                  type="button"
                  onClick={handleOrbitTour}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#18181D] text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
                >
                  <Compass className="w-3 h-3 text-[#4338CA]" />
                  360° 3D Orbit
                </button>
              )}
              {selectedPin.googleMapsUri && (
                <a
                  href={selectedPin.googleMapsUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4338CA] dark:text-blue-300 hover:underline"
                >
                  Open Maps
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        )}

        {/* Search Results List */}
        {pins.length > 0 && (
          <div className="p-4 border-b border-slate-200 dark:border-white/10 space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Locations ({pins.length})
            </p>
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {pins.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedPinId(p.id);
                    flyTo(p.location.lat, p.location.lng, { range: 950, tilt: 62, zoom: 16 });
                  }}
                  className={`w-full text-left rounded-lg p-2.5 border text-xs transition-colors cursor-pointer ${
                    selectedPinId === p.id
                      ? 'border-[#4338CA] bg-blue-50/70 dark:bg-blue-500/15'
                      : 'border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">
                      {idx + 1}. {p.name}
                    </p>
                    {typeof p.rating === 'number' && (
                      <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 shrink-0">
                        ★ {p.rating.toFixed(1)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {p.address}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* AI + 3D Maps Assistant */}
        <div className="p-4 space-y-2.5 flex-1">
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#4338CA]" />
              Ask Deep Connect AI about Places
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Uses real Google Places &amp; Routes data and flies the 3D map to results.
            </p>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={mapsAiPrompt}
              onChange={(e) => setMapsAiPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleAskMapsAi();
              }}
              placeholder="Find hospitals in Hyderabad or restaurants nearby..."
              className="flex-1 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#09090B] px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="button"
              disabled={!mapsAiPrompt.trim() || mapsAiLoading}
              onClick={() => void handleAskMapsAi()}
              className="px-3 py-2 rounded-lg bg-[#4338CA] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {mapsAiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Ask'}
            </button>
          </div>
          {mapsAiError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{mapsAiError}</p>
          )}
          {mapsAiAnswer && (
            <div className="rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-3 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
              {mapsAiAnswer}
            </div>
          )}
        </div>
      </aside>

      {/* Right Interactive 3D / 2D Map Stage (explicit height per CF2) */}
      <div className="flex-1 relative min-h-[380px] h-full">
        {viewDimension === '3d' ? (
          <Map3DCanvas
            center={cameraCenter}
            range={cameraRange}
            tilt={cameraTilt}
            heading={cameraHeading}
            mode={map3dMode}
            pins={pins}
            selectedPinId={selectedPinId}
            userLocation={userLocation}
            activeRoute={activeRoute}
            flyCommand={fly3d}
            onSelectPin={(id) => {
              setSelectedPinId(id);
              const found = pins.find((p) => p.id === id);
              if (found) {
                flyTo(found.location.lat, found.location.lng, { range: 950, tilt: 62 });
              }
            }}
            onCameraSync={(cam) => {
              setCameraCenter({ lat: cam.lat, lng: cam.lng });
              setCameraRange(cam.range);
              setCameraTilt(cam.tilt);
              setCameraHeading(cam.heading);
            }}
            onFallback2D={(reason) => {
              setFallbackNotice(reason);
              setViewDimension('2d');
            }}
          />
        ) : (
          <Map2DCanvas
            center={cameraCenter}
            zoom={zoom2d}
            pins={pins}
            selectedPinId={selectedPinId}
            userLocation={userLocation}
            activeRoute={activeRoute}
            flyCommand={fly2d}
            onSelectPin={(id) => setSelectedPinId(id)}
            onRouteTo={(pin) => void handleCalculateDirections(pin)}
            onCameraChange={(c, z) => {
              setCameraCenter(c);
              setZoom2d(z);
            }}
          />
        )}

        {/* Top-Left 3D / 2D Dimension & Layer Switcher */}
        <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-[#111115]/90 backdrop-blur-md border border-white/15 p-1 shadow-lg">
            <button
              type="button"
              onClick={() => {
                setFallbackNotice(null);
                setViewDimension('3d');
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                viewDimension === '3d'
                  ? 'bg-[#4338CA] text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              3D
            </button>
            <button
              type="button"
              onClick={() => setViewDimension('2d')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                viewDimension === '2d'
                  ? 'bg-[#4338CA] text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              2D
            </button>
          </div>

          {viewDimension === '3d' && (
            <div className="inline-flex rounded-xl bg-[#111115]/90 backdrop-blur-md border border-white/15 p-1 shadow-lg">
              {(
                [
                  { id: 'HYBRID', label: 'Hybrid' },
                  { id: 'SATELLITE', label: 'Satellite' },
                  { id: 'ROADMAP', label: 'Vector' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMap3dMode(m.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    map3dMode === m.id
                      ? 'bg-white text-[#111115]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {fallbackNotice && (
          <div className="absolute top-14 left-3 z-20 max-w-xs rounded-lg bg-[#111115]/90 text-amber-200 border border-amber-400/30 px-3 py-1.5 text-[11px] shadow-md">
            {fallbackNotice}
          </div>
        )}

        {/* Right Floating Zoom, Tilt, Rotate & 360 Orbit Controls */}
        <div className="absolute right-3 bottom-6 z-20 flex flex-col gap-1.5">
          <div className="flex flex-col rounded-xl bg-[#111115]/90 backdrop-blur-md border border-white/15 overflow-hidden shadow-lg">
            <button
              type="button"
              onClick={handleZoomIn}
              title="Zoom In"
              aria-label="Zoom In"
              className="p-2.5 text-white hover:bg-white/15 border-b border-white/10 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleZoomOut}
              title="Zoom Out"
              aria-label="Zoom Out"
              className="p-2.5 text-white hover:bg-white/15 cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>

          {viewDimension === '3d' && (
            <div className="flex flex-col rounded-xl bg-[#111115]/90 backdrop-blur-md border border-white/15 overflow-hidden shadow-lg">
              <button
                type="button"
                onClick={handleToggleTilt}
                title="Adjust 3D Tilt Angle"
                className="px-2 py-2 text-[10px] font-bold text-white hover:bg-white/15 border-b border-white/10 cursor-pointer"
              >
                {Math.round(cameraTilt)}°
              </button>
              <button
                type="button"
                onClick={() => handleRotate(-45)}
                title="Rotate Left"
                aria-label="Rotate Left"
                className="p-2.5 text-white hover:bg-white/15 border-b border-white/10 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleRotate(45)}
                title="Rotate Right"
                aria-label="Rotate Right"
                className="p-2.5 text-white hover:bg-white/15 border-b border-white/10 cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleOrbitTour}
                title="360° 3D Orbit"
                aria-label="360 Degree 3D Orbit"
                className="p-2.5 text-[#38BDF8] hover:bg-white/15 cursor-pointer"
              >
                <Compass className="w-4 h-4" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleLocateMe}
            title="Center on My Location"
            aria-label="Center on My Location"
            className="p-2.5 rounded-xl bg-[#4338CA] hover:bg-blue-700 text-white shadow-lg cursor-pointer"
          >
            <LocateFixed className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

export const MapsExplorerView: React.FC<{ focusPayload?: MapFocusPayload | null }> = ({
  focusPayload,
}) => {
  const apiKey = (import.meta.env['VITE_GOOGLE_MAPS_API_KEY'] as string | undefined) || '';

  if (!apiKey) {
    return (
      <div className="h-full flex items-center justify-center p-6 bg-white dark:bg-[#09090B]">
        <div className="max-w-md text-center space-y-3 rounded-xl border border-slate-200 dark:border-white/10 p-6">
          <Globe className="w-8 h-8 text-[#4338CA] mx-auto" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Google Maps API Key Required
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configure <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> in AI Studio Secrets or enable Google Maps Platform, then restart the server to load interactive 3D Maps.
          </p>
        </div>
      </div>
    );
  }

  return (
    <APIProvider
      apiKey={apiKey}
      version="beta"
      libraries={['places', 'marker', 'routes', 'maps3d']}
      language="en"
    >
      <MapsExplorerInner focusPayload={focusPayload} />
    </APIProvider>
  );
};
