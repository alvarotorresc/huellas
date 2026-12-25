// What anybody may ask for without an account.
import {
  codeLookupSchema,
  exploreCardSchema,
  geocodingSuggestionSchema,
  lostReportPhoneSchema,
  mapPointSchema,
  publicLostReportSchema,
  publicSightingSchema,
} from '@levy/shared';
import type { ExploreType, Species } from '@levy/shared';
import { z } from 'zod';
import { solveCaptcha } from './captcha';
import { request } from './client';
import type { RequestOptions } from './client';

interface Read {
  signal?: AbortSignal;
}

const query = (values: Record<string, string | number | undefined>) =>
  new URLSearchParams(
    Object.entries(values).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, String(value)]],
    ),
  ).toString();

export interface ExploreParams {
  lat: number;
  lng: number;
  radiusKm: number;
  species?: Species;
  type?: ExploreType;
  since?: string;
  cursor?: string;
}

export const explore = (params: ExploreParams, { signal }: Read = {}) =>
  request(`/api/v1/public/explore?${query({ ...params })}`, {
    schema: z.array(exploreCardSchema),
    signal,
  });

export interface MapParams {
  west: number;
  south: number;
  east: number;
  north: number;
  species?: Species;
  type?: ExploreType;
}

export async function mapPoints(
  { west, south, east, north, species, type }: MapParams,
  { signal }: Read = {},
) {
  const bbox = [west, south, east, north].map((value) => value.toFixed(5)).join(',');
  const { data } = await request(`/api/v1/public/map?${query({ bbox, species, type })}`, {
    schema: z.array(mapPointSchema),
    signal,
  });
  return data;
}

/** The server renders with its own options: no cache and the address of the reader. */
export async function lostReport(
  code: string,
  options: Pick<RequestOptions<z.ZodType>, 'headers' | 'cache' | 'signal'> = {},
) {
  const { data } = await request(`/api/v1/public/lost-reports/${encodeURIComponent(code)}`, {
    ...options,
    schema: publicLostReportSchema,
  });
  return data;
}

export async function publicSighting(
  id: string,
  options: Pick<RequestOptions<z.ZodType>, 'headers' | 'cache' | 'signal'> = {},
) {
  const { data } = await request(`/api/v1/public/sightings/${encodeURIComponent(id)}`, {
    ...options,
    schema: publicSightingSchema,
  });
  return data;
}

export async function lookupCode(
  code: string,
  options: Pick<RequestOptions<z.ZodType>, 'headers' | 'cache' | 'signal'> = {},
) {
  const { data } = await request(`/api/v1/public/codes/${encodeURIComponent(code)}`, {
    ...options,
    schema: codeLookupSchema,
  });
  return data;
}

/** Asking costs a proof of work, which the phone does on its own. */
export async function ownerPhone(code: string) {
  const { payload } = await solveCaptcha();
  const { data } = await request(`/api/v1/public/lost-reports/${encodeURIComponent(code)}/phone`, {
    method: 'POST',
    body: { captcha: payload },
    schema: lostReportPhoneSchema,
  });
  return data;
}

export async function suggestPlaces(text: string, { signal }: Read = {}) {
  const { data } = await request(`/api/v1/geocoding/suggestions?${query({ q: text })}`, {
    schema: z.array(geocodingSuggestionSchema),
    signal,
  });
  return data;
}
