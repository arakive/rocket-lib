import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Map as MapLibreMap, Popup } from 'maplibre-gl';
import { RocketMapRef } from '../map-ref';
import { RocketMarker } from './marker';

@Component({
  imports: [RocketMarker],
  template: `
    <rocket-marker [coordinates]="[-3.7, 40.4]">
      <ng-template #popup>
        <button type="button" (click)="action()">{{ label() }}</button>
      </ng-template>
    </rocket-marker>
  `,
})
class TestHost {
  readonly label = signal('Abrir detalles');
  readonly action = vi.fn();
}

describe('RocketMarker popup', () => {
  let clickMarker: (() => void) | null;
  const popups: FakePopup[] = [];

  class FakePopup {
    readonly remove = vi.fn(() => this.close?.());
    content: HTMLElement | null = null;
    private close: (() => void) | null = null;

    constructor() {
      popups.push(this);
    }

    setLngLat(): this {
      return this;
    }

    setDOMContent(content: HTMLElement): this {
      this.content = content;
      return this;
    }

    on(event: string, listener: () => void): this {
      if (event === 'close') {
        this.close = listener;
      }
      return this;
    }

    addTo(): this {
      return this;
    }
  }

  const map = {
    isStyleLoaded: vi.fn(() => true),
    getSource: vi.fn(() => undefined),
    getLayer: vi.fn(() => undefined),
    addSource: vi.fn(),
    addLayer: vi.fn(),
    off: vi.fn(),
    on: vi.fn((event: string, layer: string, listener: () => void) => {
      if (event === 'click') {
        clickMarker = listener;
      }
    }),
    getCanvas: vi.fn(() => ({ style: { cursor: '' } })),
  };

  beforeEach(() => {
    clickMarker = null;
    popups.length = 0;
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: RocketMapRef,
          useValue: {
            map: signal(map as unknown as MapLibreMap),
            popupConstructor: signal(FakePopup as unknown as typeof Popup),
          },
        },
      ],
    });
  });

  it('creates content on click and destroys its Angular view on close', () => {
    const fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();

    expect(popups).toHaveLength(0);
    clickMarker?.();
    const firstButton = popups[0].content?.querySelector('button');
    expect(firstButton?.textContent).toContain('Abrir detalles');
    firstButton?.click();
    expect(fixture.componentInstance.action).toHaveBeenCalledOnce();

    popups[0].remove();
    firstButton?.click();
    expect(fixture.componentInstance.action).toHaveBeenCalledOnce();

    clickMarker?.();
    expect(popups).toHaveLength(2);
    expect(popups[1].content?.querySelector('button')).not.toBe(firstButton);

    fixture.destroy();
    expect(popups[1].remove).toHaveBeenCalledOnce();
  });
});
