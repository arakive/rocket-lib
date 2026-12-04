import { Injectable, signal } from '@angular/core';
import type { Map, Marker, Popup } from 'maplibre-gl';

/** Shared map instance for projected map layers. */
@Injectable()
export class RocketMapRef {
  readonly map = signal<Map | null>(null);
  readonly markerConstructor = signal<typeof Marker | null>(null);
  readonly popupConstructor = signal<typeof Popup | null>(null);
}
