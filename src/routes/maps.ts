import type { Express, Response } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  MapsApiError,
  computeDirections,
  searchNearbyPlaces,
  searchPlacesByText,
} from '../lib/mapsServer.ts';

const searchSchema = z.object({
  query: z.string().trim().min(1, 'Please enter a city, place, or address to search.').max(200),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  radiusMeters: z.number().min(500).max(50000).optional(),
  maxResults: z.number().int().min(1).max(12).optional(),
  languageCode: z.string().max(12).optional(),
});

const nearbySchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  category: z.string().max(40).optional(),
  includedTypes: z.array(z.string().max(60)).max(6).optional(),
  radiusMeters: z.number().min(500).max(50000).optional(),
  maxResults: z.number().int().min(1).max(12).optional(),
  languageCode: z.string().max(12).optional(),
});

const pointOrText = z.union([
  z.string().trim().min(1).max(200),
  z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    label: z.string().max(160).optional(),
  }),
]);

const routesSchema = z.object({
  origin: pointOrText,
  destination: pointOrText,
  travelMode: z.enum(['DRIVE', 'WALK', 'TRANSIT', 'TWO_WHEELER']).optional(),
  languageCode: z.string().max(12).optional(),
});

function sendMapsError(res: Response, err: unknown, fallback: string) {
  if (err instanceof MapsApiError) {
    res.status(err.status).json({
      error: err.message,
      quotaExceeded: err.quotaExceeded,
    });
    return;
  }
  res.status(500).json({
    error: err instanceof Error ? err.message : fallback,
    quotaExceeded: false,
  });
}

export function registerMapsRoutes(app: Express) {
  app.post('/api/maps/search', requireAuth, async (req: AuthRequest, res: Response) => {
    const parsed = searchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid search input.' });
      return;
    }

    try {
      const places = await searchPlacesByText(parsed.data);
      res.json({ places });
    } catch (err) {
      sendMapsError(res, err, 'Unable to search places.');
    }
  });

  app.post('/api/maps/nearby', requireAuth, async (req: AuthRequest, res: Response) => {
    const parsed = nearbySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid nearby query.' });
      return;
    }

    try {
      const places = await searchNearbyPlaces(parsed.data);
      res.json({ places });
    } catch (err) {
      sendMapsError(res, err, 'Unable to load nearby places.');
    }
  });

  app.post('/api/maps/routes', requireAuth, async (req: AuthRequest, res: Response) => {
    const parsed = routesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid route request.' });
      return;
    }

    try {
      const route = await computeDirections(parsed.data);
      res.json({ route });
    } catch (err) {
      sendMapsError(res, err, 'Unable to calculate route directions.');
    }
  });
}
