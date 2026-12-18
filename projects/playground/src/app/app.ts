import { Component, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterOutlet } from '@angular/router';
import { RocketButton } from 'rocket-lib/button';
import { RocketCard } from 'rocket-lib/card';
import { ColDef, GetDataSource, RocketDataTable } from 'rocket-lib/data-table';
import {
  CustomMarker,
  CustomMarkerGroup,
  type CustomMarkerFeature,
  RocketLine,
  RocketMap,
  RocketMarker,
  RocketMarkerGroup,
} from 'rocket-lib/map';
import { interval, of, tap } from 'rxjs';
import { ELEMENT_DATA, MOCK_FEATURE_COLLECTION, MOCK_LINE_GEOJSON } from './mocks/mocks';
import { PeriodicElement } from './models/periodic-element.interface';

@Component({
  imports: [
    RouterOutlet,
    RocketButton,
    RocketCard,
    RocketDataTable,
    RocketMap,
    CustomMarker,
    CustomMarkerGroup,
    RocketMarker,
    RocketMarkerGroup,
    RocketLine,
  ],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('playground');
  protected readonly second = signal(0);

  protected readonly dataSource = new GetDataSource<PeriodicElement>(() =>
    of({ records: ELEMENT_DATA, totalRecords: ELEMENT_DATA.length }),
  );
  protected readonly markerGroupGeoJSON = MOCK_FEATURE_COLLECTION;
  protected readonly customMarkerGroupGeoJSON = signal(MOCK_FEATURE_COLLECTION);
  protected readonly placeLabel = (feature: CustomMarkerFeature) =>
    `Abrir información de ${feature.properties?.['name'] ?? 'punto'}`;
  protected readonly lineGeoJSON = signal(MOCK_LINE_GEOJSON);
  protected readonly busStop = signal<CustomMarkerFeature>({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [2.1709, 41.3874] },
    properties: {
      name: 'Plaça de Catalunya',
      line: '24',
      destination: 'Carmel',
      minutes: 6,
    },
  });
  protected readonly showBusStopDetails = signal(false);
  private busArrivalStep = 0;
  private readonly busArrivalMinutes = [6, 4, 2, 1, 8];

  columns: ColDef<PeriodicElement>[] = [
    { key: 'position', label: 'Position' },
    { key: 'name', label: 'Name' },
    { key: 'weight', label: 'Weight' },
    { key: 'symbol', label: 'Symbol' },
  ];

  constructor() {
    interval(1000)
      .pipe(
        tap(() => this.second.update((x) => x + 1)),
        takeUntilDestroyed(),
      )
      .subscribe();

    interval(6000)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.updateBusArrival());
  }

  protected updateBusArrival(): void {
    this.busArrivalStep = (this.busArrivalStep + 1) % this.busArrivalMinutes.length;
    this.busStop.update((feature) => ({
      ...feature,
      properties: {
        ...feature.properties,
        minutes: this.busArrivalMinutes[this.busArrivalStep],
      },
    }));
  }

  protected toggleBusStopDetails(): void {
    this.showBusStopDetails.update((visible) => !visible);
  }

  protected moveGroupPlace(): void {
    this.customMarkerGroupGeoJSON.update((collection) => ({
      ...collection,
      features: collection.features.map((feature, index) => index === 0
        ? {
            ...feature,
            geometry: {
              ...feature.geometry,
              coordinates: [feature.geometry.coordinates[0] + 0.0002, feature.geometry.coordinates[1]],
            },
            properties: { ...feature.properties, name: 'Catedral de Girona · actualizada' },
          }
        : feature),
    }));
  }
}
