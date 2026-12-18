import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { FeatureCollection, Point } from 'geojson';
import type { Map as MapLibreMap, Marker, Popup } from 'maplibre-gl';
import { RocketMapRef } from '../map-ref';
import { CustomMarkerGroup } from './custom-marker-group';

const collection: FeatureCollection<Point> = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', id: 'one', geometry: { type: 'Point', coordinates: [2, 41] }, properties: { name: 'Uno' } },
    { type: 'Feature', id: 'two', geometry: { type: 'Point', coordinates: [2.01, 41] }, properties: { name: 'Dos' } },
  ],
};

@Component({
  imports: [CustomMarkerGroup],
  template: `
    <rocket-custom-marker-group [geojson]="data()" [ariaLabel]="label()" [cluster]="useClusters()" multiplePopup>
      <ng-template #marker let-feature><span class="icon">{{ feature.properties?.['name'] }}</span></ng-template>
      <ng-template #cluster let-feature><span class="cluster">{{ feature.properties?.['point_count'] }}</span></ng-template>
      <ng-template #popup let-feature><button type="button" (click)="action(feature)">{{ feature.properties?.['name'] }}</button></ng-template>
    </rocket-custom-marker-group>
  `,
})
class Host {
  readonly data = signal(collection);
  readonly useClusters = signal(false);
  readonly label = signal((feature: (typeof collection.features)[number]) => `Abrir ${feature.properties?.['name']}`);
  readonly action = vi.fn();
}

describe('CustomMarkerGroup', () => {
  const markers: FakeMarker[] = [];
  const popups: FakePopup[] = [];
  const sources = new Map<string, { type: 'geojson'; setData: ReturnType<typeof vi.fn>; getClusterExpansionZoom: ReturnType<typeof vi.fn> }>();
  const layers = new Set<string>();
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  let visibleFeatures: unknown[] = [];
  let styleLoaded = true;
  const map = {
    isStyleLoaded: () => styleLoaded,
    addSource: vi.fn((id: string, _options: { data: FeatureCollection<Point> }) => sources.set(id, {
      type: 'geojson',
      setData: vi.fn(),
      getClusterExpansionZoom: vi.fn().mockResolvedValue(14),
    })),
    getSource: (id: string) => sources.get(id),
    removeSource: vi.fn((id: string) => sources.delete(id)),
    addLayer: vi.fn((layer: { id: string }) => layers.add(layer.id)),
    getLayer: (id: string) => layers.has(id),
    removeLayer: vi.fn((id: string) => layers.delete(id)),
    queryRenderedFeatures: vi.fn(() => visibleFeatures),
    fitBounds: vi.fn(),
    easeTo: vi.fn(),
    on: vi.fn((name: string, callback: (...args: unknown[]) => void) => {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name)?.add(callback);
    }),
    once: vi.fn((name: string, callback: (...args: unknown[]) => void) => {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name)?.add(callback);
    }),
    off: vi.fn((name: string, callback: (...args: unknown[]) => void) => listeners.get(name)?.delete(callback)),
  };

  class FakePopup {
    readonly element = document.createElement('div');
    readonly listeners = new Map<string, () => void>();
    readonly remove = vi.fn(() => this.listeners.get('close')?.());

    constructor() { popups.push(this); }
    on(name: string, callback: () => void): this { this.listeners.set(name, callback); return this; }
    off(name: string): this { this.listeners.delete(name); return this; }
    open(): void { this.listeners.get('open')?.(); }
    setDOMContent(content: HTMLElement): this { this.element.replaceChildren(content); return this; }
    getElement(): HTMLElement { return this.element; }
  }

  class FakeMarker {
    coordinates: [number, number] | undefined;
    popup: FakePopup | null = null;
    readonly remove = vi.fn(() => this.popup?.remove());
    readonly setLngLat = vi.fn((coordinates: [number, number]) => { this.coordinates = coordinates; return this; });
    constructor(readonly options: { element: HTMLElement }) { markers.push(this); }
    addTo(): this { return this; }
    setPopup(popup: FakePopup): this { this.popup = popup; return this; }
  }

  beforeEach(() => {
    markers.length = 0;
    popups.length = 0;
    sources.clear();
    layers.clear();
    listeners.clear();
    visibleFeatures = [];
    styleLoaded = true;
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [{
        provide: RocketMapRef,
        useValue: {
          map: signal(map as unknown as MapLibreMap),
          markerConstructor: signal(FakeMarker as unknown as typeof Marker),
          popupConstructor: signal(FakePopup as unknown as typeof Popup),
        },
      }],
    });
  });

  it('updates point icons, position, and open popup without recreating them', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    expect(markers).toHaveLength(2);
    const marker = markers[0];
    const icon = marker.options.element.querySelector('.icon');
    marker.popup?.open();
    const button = marker.popup?.element.querySelector('button');

    fixture.componentInstance.data.set({
      ...collection,
      features: [{ ...collection.features[0], geometry: { type: 'Point', coordinates: [3, 42] }, properties: { name: 'Nuevo' } }, collection.features[1]],
    });
    fixture.detectChanges();

    expect(markers).toHaveLength(2);
    expect(marker.remove).not.toHaveBeenCalled();
    expect(marker.coordinates).toEqual([3, 42]);
    expect(marker.options.element.querySelector('.icon')).toBe(icon);
    expect(icon?.textContent).toBe('Nuevo');
    expect(marker.options.element.getAttribute('aria-label')).toBe('Abrir Nuevo');
    expect(marker.popup?.element.querySelector('button')).toBe(button);
    expect(button?.textContent).toBe('Nuevo');
    button?.click();
    expect(fixture.componentInstance.action).toHaveBeenCalledWith(fixture.componentInstance.data().features[0]);

    fixture.destroy();
    expect(marker.remove).toHaveBeenCalledOnce();
  });

  it('renders clustered source features and expands a cluster on activation', async () => {
    visibleFeatures = [{
      type: 'Feature',
      id: 17,
      geometry: { type: 'Point', coordinates: [2, 41] },
      properties: { cluster_id: 17, point_count: 2, point_count_abbreviated: '2' },
    }];
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.useClusters.set(true);
    fixture.detectChanges();

    expect(map.addSource).toHaveBeenCalledOnce();
    expect(markers).toHaveLength(1);
    expect(markers[0].options.element.querySelector('.cluster')?.textContent).toBe('2');
    expect(markers[0].options.element.tabIndex).toBe(0);

    fixture.componentInstance.data.set({
      ...collection,
      features: collection.features.map((feature) => ({
        ...feature,
        properties: { ...feature.properties, updated: true },
      })),
    });
    fixture.detectChanges();
    expect(sources.values().next().value?.setData).toHaveBeenCalled();
    expect(markers).toHaveLength(1);

    const source = sources.values().next().value;
    const dataUpdates = source?.setData.mock.calls.length;
    fixture.componentInstance.label.set((feature) => `Detalles de ${feature.properties?.['name']}`);
    fixture.detectChanges();
    expect(source?.setData).toHaveBeenCalledTimes(dataUpdates ?? 0);

    markers[0].options.element.click();
    await Promise.resolve();
    expect(map.easeTo).toHaveBeenCalledWith({ center: [2, 41], zoom: 14 });

    visibleFeatures = collection.features.map((feature) => ({
      ...feature,
      id: undefined,
      properties: {
        ...feature.properties,
        __rocket_custom_marker_group_id: String(feature.id),
      },
    }));
    for (const listener of listeners.get('idle') ?? []) listener();
    expect(markers[0].remove).toHaveBeenCalledOnce();
    expect(markers).toHaveLength(3);
    expect(markers[1].options.element.querySelector('.icon')?.textContent).toBe('Uno');
    expect(markers[2].options.element.querySelector('.icon')?.textContent).toBe('Dos');
    expect(markers[1].options.element.getAttribute('aria-label')).toBe('Detalles de Uno');

    fixture.destroy();
    expect(markers[1].remove).toHaveBeenCalledOnce();
    expect(markers[2].remove).toHaveBeenCalledOnce();
    expect(map.removeSource).toHaveBeenCalledOnce();
    expect(listeners.get('sourcedata')?.size).toBe(0);
  });

  it('uses the latest data when the style finishes loading', () => {
    styleLoaded = false;
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.useClusters.set(true);
    fixture.detectChanges();
    expect(map.addSource).not.toHaveBeenCalled();

    fixture.componentInstance.data.set({
      ...collection,
      features: [{ ...collection.features[0], properties: { name: 'Actualizado' } }],
    });
    fixture.detectChanges();
    for (const listener of listeners.get('style.load') ?? []) listener();

    expect(map.addSource).toHaveBeenCalledOnce();
    expect(map.addSource.mock.calls[0][1].data.features).toHaveLength(1);
    expect(map.addSource.mock.calls[0][1].data.features[0].properties?.['name']).toBe('Actualizado');
    fixture.destroy();
  });
});
