import { Component, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Map as MapLibreMap, Marker, Popup } from 'maplibre-gl';
import { RocketMapRef } from '../map-ref';
import { CustomMarker, type CustomMarkerFeature } from './custom-marker';

const firstFeature: CustomMarkerFeature = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [-3.7, 40.4] },
  properties: { name: 'Madrid', active: true },
};

@Component({
  imports: [CustomMarker],
  template: `
    <rocket-custom-marker [feature]="feature()">
      <ng-template #marker let-feature>
        @let properties = feature.properties;
        <div class="custom-icon">{{ properties?.['name'] }} {{ properties?.['active'] }}</div>
      </ng-template>
    </rocket-custom-marker>
  `,
})
class TestHost {
  readonly feature = signal(firstFeature);
}

@Component({
  imports: [CustomMarker],
  template: `
    <rocket-custom-marker
      [feature]="feature()"
      [ariaLabel]="label()"
      anchor="bottom"
      [popupOffset]="72"
    >
      <ng-template #marker let-feature>
        <div class="custom-icon">{{ feature.properties?.['name'] }}</div>
      </ng-template>
      <ng-template #popup let-feature>
        <p>{{ liveValue() }}</p>
        <button type="button" (click)="openDetails(feature)">
          Ver {{ feature.properties?.['name'] }}
        </button>
      </ng-template>
    </rocket-custom-marker>
  `,
})
class PopupHost {
  readonly feature = signal(firstFeature);
  readonly label = computed(() => `Abrir detalles de ${this.feature().properties?.['name']}`);
  readonly liveValue = signal('Estado inicial');
  readonly openDetails = vi.fn();
}

@Component({
  imports: [CustomMarker],
  template: `
    <rocket-custom-marker [feature]="feature">
      <ng-template #marker let-feature>
        <div>{{ feature.properties?.['name'] }}</div>
      </ng-template>
      @if (showPopup()) {
        <ng-template #popup let-feature>
          <p>{{ feature.properties?.['name'] }}</p>
        </ng-template>
      }
    </rocket-custom-marker>
  `,
})
class DynamicPopupHost {
  readonly feature = firstFeature;
  readonly showPopup = signal(false);
}

describe('CustomMarker', () => {
  const map = {} as MapLibreMap;
  const instances: FakeMarker[] = [];
  const popups: FakePopup[] = [];

  class FakePopup {
    readonly remove = vi.fn(() => {
      this.listeners.get('close')?.();
      this.content = null;
      this.element.replaceChildren();
    });
    readonly element = document.createElement('div');
    private readonly listeners = new Map<string, () => void>();
    content: HTMLElement | null = null;

    constructor(readonly options: { anchor: string; offset: [number, number]; focusAfterOpen: boolean }) {
      popups.push(this);
    }

    on(event: string, listener: () => void): this {
      this.listeners.set(event, listener);
      return this;
    }

    off(event: string): this {
      this.listeners.delete(event);
      return this;
    }

    open(): void {
      this.listeners.get('open')?.();
    }

    setDOMContent(content: HTMLElement): this {
      this.content = content;
      this.element.replaceChildren(content);
      return this;
    }

    getElement(): HTMLElement {
      return this.element;
    }
  }

  class FakeMarker {
    readonly remove = vi.fn(() => this.popup?.remove());
    coordinates: [number, number] | undefined;
    popup: FakePopup | null = null;
    readonly setLngLat = vi.fn((coordinates: [number, number]) => {
      this.coordinates = coordinates;
      return this;
    });

    constructor(readonly options: { element: HTMLElement; anchor: string }) {
      instances.push(this);
    }

    addTo(): this {
      return this;
    }

    setPopup(popup: FakePopup): this {
      this.popup = popup;
      return this;
    }
  }

  beforeEach(() => {
    instances.length = 0;
    popups.length = 0;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: RocketMapRef,
          useValue: {
            map: signal(map),
            markerConstructor: signal(FakeMarker as unknown as typeof Marker),
            popupConstructor: signal(FakePopup as unknown as typeof Popup),
          },
        },
      ],
    });
  });

  it('renders the feature and properties in the supplied HTML', () => {
    const fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();

    expect(instances).toHaveLength(1);
    expect(instances[0].coordinates).toEqual([-3.7, 40.4]);
    expect(instances[0].options.element.textContent).toContain('Madrid true');
    expect(instances[0].options.element.style.cursor).toBe('');
    expect(instances[0].popup).toBeNull();

    fixture.destroy();
    expect(instances[0].remove).toHaveBeenCalledOnce();
  });

  it('updates properties and position without recreating the marker or its HTML', () => {
    const fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
    const icon = instances[0].options.element.querySelector('.custom-icon');

    fixture.componentInstance.feature.set({
      ...firstFeature,
      properties: { name: 'Centro', active: false },
    });
    fixture.detectChanges();

    expect(instances).toHaveLength(1);
    expect(instances[0].options.element.querySelector('.custom-icon')).toBe(icon);
    expect(icon?.textContent).toContain('Centro false');
    expect(instances[0].setLngLat).toHaveBeenCalledTimes(1);

    fixture.componentInstance.feature.set({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [2.1, 41.5] },
      properties: { name: 'Barcelona', active: false },
    });
    fixture.detectChanges();

    expect(instances).toHaveLength(1);
    expect(instances[0].remove).not.toHaveBeenCalled();
    expect(instances[0].setLngLat).toHaveBeenCalledTimes(2);
    expect(instances[0].coordinates).toEqual([2.1, 41.5]);
    expect(instances[0].options.element.querySelector('.custom-icon')).toBe(icon);
    expect(icon?.textContent).toContain('Barcelona false');
  });

  it('creates popup content on open, updates it, and destroys it on close', () => {
    const fixture = TestBed.createComponent(PopupHost);
    fixture.detectChanges();

    const marker = instances[0];
    const popup = popups[0];

    expect(marker.popup).toBe(popup);
    expect(marker.options.anchor).toBe('bottom');
    expect(popup.options.offset).toEqual([0, -72]);
    expect(popup.content).toBeNull();
    expect(marker.options.element.style.cursor).toBe('pointer');
    expect(marker.options.element.getAttribute('role')).toBe('button');
    expect(marker.options.element.tabIndex).toBe(0);
    expect(marker.options.element.getAttribute('aria-label')).toBe('Abrir detalles de Madrid');

    popup.open();
    const button = popup.content?.querySelector('button');
    expect(button?.textContent).toContain('Ver Madrid');

    fixture.componentInstance.liveValue.set('Estado actualizado');
    fixture.detectChanges();
    expect(instances).toHaveLength(1);
    expect(popups).toHaveLength(1);
    expect(popup.remove).not.toHaveBeenCalled();
    expect(popup.content?.textContent).toContain('Estado actualizado');
    expect(popup.content?.querySelector('button')).toBe(button);

    fixture.componentInstance.feature.set({
      ...firstFeature,
      properties: { name: 'Centro', active: false },
    });
    fixture.detectChanges();

    expect(instances).toHaveLength(1);
    expect(popups).toHaveLength(1);
    expect(marker.options.element.getAttribute('aria-label')).toBe('Abrir detalles de Centro');
    expect(popup.content?.querySelector('button')).toBe(button);
    expect(button?.textContent).toContain('Ver Centro');
    button?.click();
    expect(fixture.componentInstance.openDetails).toHaveBeenCalledWith(fixture.componentInstance.feature());

    popup.remove();
    expect(popup.content).toBeNull();
    popup.open();
    expect(popup.content?.querySelector('button')).not.toBe(button);
    expect(popup.content?.textContent).toContain('Ver Centro');

    fixture.destroy();
    expect(marker.remove).toHaveBeenCalledOnce();
    expect(popup.remove).toHaveBeenCalledTimes(2);
  });

  it('replaces the marker when a popup template is added later', () => {
    const fixture = TestBed.createComponent(DynamicPopupHost);
    fixture.detectChanges();

    expect(instances).toHaveLength(1);
    expect(instances[0].popup).toBeNull();

    fixture.componentInstance.showPopup.set(true);
    fixture.detectChanges();

    expect(instances).toHaveLength(2);
    expect(instances[0].remove).toHaveBeenCalledOnce();
    expect(instances[1].popup).toBe(popups[0]);
    expect(instances[1].options.element.style.cursor).toBe('pointer');
  });
});
