// The map of the design: salmon water, white streets, no buildings and few
// words, so that the zones and the animals are what is seen first.
import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl';

export type MapTheme = 'light' | 'dark';

const TILES = 'https://tiles.openfreemap.org/planet';
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const SOURCE = 'osm';

export const MAP_COLORS = {
  light: {
    land: '#fce7df',
    water: '#ffa795',
    park: '#f2d0c2',
    road: '#ffffff',
    casing: '#efc4b7',
    border: '#a86d7a',
    text: '#430a1d',
    textSoft: '#6e3546',
    halo: '#fff2ee',
    zoneLine: '#430a1d',
    zoneFill: '#a81f3b',
    zoneOpacity: 0.08,
  },
  dark: {
    land: '#2c0716',
    water: '#8a3a40',
    park: '#3d0f21',
    road: '#5c1e31',
    casing: '#1d040c',
    border: '#b9808c',
    text: '#ffe4dc',
    textSoft: '#dfb0a5',
    halo: '#22050f',
    zoneLine: '#ffe4dc',
    zoneFill: '#ff937f',
    zoneOpacity: 0.12,
  },
} as const;

type Layer = StyleSpecification['layers'][number];
type Filter = NonNullable<Extract<Layer, { type: 'line' }>['filter']>;

const classIn = (...classes: string[]): Filter => ['match', ['get', 'class'], classes, true, false];

const name: ExpressionSpecification = [
  'coalesce',
  ['get', 'name:es'],
  ['get', 'name:latin'],
  ['get', 'name'],
];
const empty = { type: 'FeatureCollection' as const, features: [] };

/** The zones are drawn under every label; `spacers` keeps labels off the markers. */
export function mapStyle(theme: MapTheme): StyleSpecification {
  const c = MAP_COLORS[theme];

  const road = (
    id: string,
    classes: string[],
    minzoom: number,
    widths: [number, number],
    color: string,
    extra = 0,
  ): Layer => ({
    id,
    type: 'line',
    source: SOURCE,
    'source-layer': 'transportation',
    minzoom,
    filter: classIn(...classes),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': color,
      'line-width': [
        'interpolate',
        ['exponential', 1.6],
        ['zoom'],
        11,
        widths[0] + extra,
        16,
        widths[1] + extra,
      ],
    },
  });

  const place = (
    id: string,
    classes: string[],
    zooms: [number, number],
    sizes: [number, number],
  ): Layer => ({
    id,
    type: 'symbol',
    source: SOURCE,
    'source-layer': 'place',
    minzoom: zooms[0],
    maxzoom: zooms[1],
    filter: classIn(...classes),
    layout: {
      'text-field': name,
      'text-font': ['Noto Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], zooms[0], sizes[0], 15, sizes[1]],
      'text-max-width': 7,
      'text-padding': 14,
      // A name moves aside before it gives up: markers take their place first.
      'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right'],
      'text-radial-offset': 0.8,
      'symbol-sort-key': ['coalesce', ['get', 'rank'], 20],
    },
    paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 2 },
  });

  const border = (
    id: string,
    level: number,
    minzoom: number,
    width: number,
    dash: number[],
  ): Layer => ({
    id,
    type: 'line',
    source: SOURCE,
    'source-layer': 'boundary',
    minzoom,
    maxzoom: 11,
    filter: ['all', ['==', ['get', 'admin_level'], level], ['!=', ['get', 'maritime'], 1]],
    paint: { 'line-color': c.border, 'line-width': width, 'line-dasharray': dash },
  });

  return {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      [SOURCE]: { type: 'vector', url: TILES },
      zones: { type: 'geojson', data: empty },
      spacers: { type: 'geojson', data: empty },
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },
      {
        id: 'park',
        type: 'fill',
        source: SOURCE,
        'source-layer': 'park',
        minzoom: 9,
        paint: { 'fill-color': c.park },
      },
      {
        id: 'green',
        type: 'fill',
        source: SOURCE,
        'source-layer': 'landcover',
        minzoom: 9,
        filter: classIn('wood', 'grass'),
        paint: { 'fill-color': c.park },
      },
      {
        id: 'water',
        type: 'fill',
        source: SOURCE,
        'source-layer': 'water',
        paint: { 'fill-color': c.water },
      },
      {
        id: 'river',
        type: 'line',
        source: SOURCE,
        'source-layer': 'waterway',
        minzoom: 8,
        filter: classIn('river'),
        paint: { 'line-color': c.water, 'line-width': 2 },
      },
      // Regions would clutter the whole country seen on a phone.
      border('region', 4, 5.5, 1, [3, 2]),
      border('country', 2, 0, 1.6, [1, 0]),
      road('street-casing', ['minor'], 14, [0.5, 6], c.casing, 1.5),
      road(
        'avenue-casing',
        ['primary', 'trunk', 'secondary', 'tertiary'],
        12,
        [1.6, 12],
        c.casing,
        2,
      ),
      road('street', ['minor'], 13, [0.5, 6], c.road),
      road('avenue', ['secondary', 'tertiary'], 11, [1.4, 11], c.road),
      road('main', ['primary', 'trunk'], 8, [2, 13], c.road),
      road('motorway', ['motorway'], 6, [2, 14], c.road),
      {
        id: 'zone-fill',
        type: 'fill',
        source: 'zones',
        paint: { 'fill-color': c.zoneFill, 'fill-opacity': c.zoneOpacity },
      },
      {
        id: 'zone-line',
        type: 'line',
        source: 'zones',
        // Neighbouring zones overlap: only the chosen one is drawn in full.
        paint: {
          'line-color': c.zoneLine,
          'line-width': ['case', ['==', ['get', 'selected'], true], 4, 2],
          'line-opacity': ['case', ['==', ['get', 'selected'], true], 1, 0.55],
        },
      },
      {
        id: 'street-name',
        type: 'symbol',
        source: SOURCE,
        'source-layer': 'transportation_name',
        minzoom: 14,
        filter: classIn('primary', 'secondary', 'tertiary', 'trunk'),
        layout: {
          'symbol-placement': 'line',
          'text-field': name,
          'text-font': ['Noto Sans Regular'],
          'text-size': 13,
          'symbol-spacing': 420,
        },
        paint: { 'text-color': c.textSoft, 'text-halo-color': c.halo, 'text-halo-width': 2 },
      },
      place('neighbourhood', ['suburb', 'neighbourhood', 'quarter'], [12.5, 24], [13, 17]),
      place('town', ['town', 'village'], [9, 13], [12, 16]),
      place('city', ['city'], [4, 12.5], [13, 22]),
      {
        id: 'spacers',
        type: 'symbol',
        source: 'spacers',
        layout: { 'icon-image': 'spacer', 'icon-allow-overlap': true },
      },
    ],
  };
}
