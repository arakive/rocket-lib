import { InjectionToken } from '@angular/core';
import type { MapOptions } from 'maplibre-gl';

/** Base style used by maps without an explicit mapStyle input. */
export const ROCKET_MAP_STYLE = new InjectionToken<NonNullable<MapOptions['style']>>(
  'Rocket map base style',
  {
    providedIn: 'root',
    factory: () => 'https://tiles.openfreemap.org/styles/liberty',
  },
);
