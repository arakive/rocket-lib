import { createDirectiveFactory } from '@ngneat/spectator/vitest';
import type { FeatureCollection } from 'geojson';
import { RocketMapRef } from '../map-ref';
import { RocketLine } from './line';

describe('RocketLine', () => {
  const geojson: FeatureCollection = {
    type: 'FeatureCollection',
    features: [],
  };

  const createDirective = createDirectiveFactory({
    directive: RocketLine,
    template: '<rocket-line [geojson]="geojson"></rocket-line>',
    providers: [{ provide: RocketMapRef, useValue: { map: () => null } }],
  });

  it('should create an instance', () => {
    const spectator = createDirective(undefined, { hostProps: { geojson } });
    expect(spectator.directive).toBeTruthy();
  });
});
