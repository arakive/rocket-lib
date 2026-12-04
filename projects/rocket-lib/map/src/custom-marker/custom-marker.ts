import { DOCUMENT } from '@angular/common';
import {
  contentChild,
  Directive,
  effect,
  type EmbeddedViewRef,
  inject,
  input,
  signal,
  type Signal,
  TemplateRef,
  untracked,
  ViewContainerRef,
} from '@angular/core';
import type { Feature, GeoJsonProperties, Point } from 'geojson';
import type {
  Map as MapLibreMap,
  Marker as MapLibreMarker,
  MarkerOptions,
  Popup as MapLibrePopup,
} from 'maplibre-gl';
import { RocketMapRef } from '../map-ref';

export type CustomMarkerFeature = Feature<Point, GeoJsonProperties>;

export interface CustomMarkerContext {
  $implicit: CustomMarkerFeature;
}

type MarkerView = EmbeddedViewRef<CustomMarkerContext>;

interface PopupBinding {
  view: Signal<MarkerView | null>;
  destroy(): void;
}

interface ActiveMarker {
  marker: MapLibreMarker;
  view: MarkerView;
  element: HTMLElement;
  popup: PopupBinding | null;
}

/** Displays an Angular template as a MapLibre DOM marker. */
@Directive({
  selector: 'rocket-custom-marker',
})
export class CustomMarker {
  private readonly mapRef = inject(RocketMapRef);
  private readonly viewContainerRef = inject(ViewContainerRef);
  private readonly document = inject(DOCUMENT);
  private readonly activeMarker = signal<ActiveMarker | null>(null);
  private lastCoordinates: readonly [number, number] | null = null;

  /** A GeoJSON point used for the marker position and template context. */
  readonly feature = input.required<CustomMarkerFeature>();
  /** MapLibre anchor that aligns the icon with the feature coordinate. */
  readonly anchor = input<NonNullable<MarkerOptions['anchor']>>('center');
  /** Vertical distance in pixels between the coordinate and the popup. */
  readonly popupOffset = input(0);
  /** Accessible name for an icon that opens a popup. */
  readonly ariaLabel = input<string>();
  readonly markerTemplate = contentChild<TemplateRef<CustomMarkerContext>>('marker');
  readonly popupTemplate = contentChild<TemplateRef<CustomMarkerContext>>('popup');

  constructor() {
    effect((onCleanup) => {
      const map = this.mapRef.map();
      const Marker = this.mapRef.markerConstructor();
      const Popup = this.mapRef.popupConstructor();
      const template = this.markerTemplate();
      const popupTemplate = this.popupTemplate();

      if (map && Marker && template && (!popupTemplate || Popup)) {
        const destroyMarker = this.mountMarker(map, Marker, template, popupTemplate, Popup);
        onCleanup(destroyMarker);
      }
    });

    effect(() => this.updateMarker());
  }

  private mountMarker(
    map: MapLibreMap,
    Marker: typeof MapLibreMarker,
    template: TemplateRef<CustomMarkerContext>,
    popupTemplate: TemplateRef<CustomMarkerContext> | undefined,
    Popup: typeof MapLibrePopup | null,
  ): () => void {
    // Feature changes update the existing marker instead of creating another one.
    const feature = untracked(() => this.feature());
    const view = this.viewContainerRef.createEmbeddedView(template, { $implicit: feature });
    const element = this.contentFrom(view);
    const [longitude, latitude] = feature.geometry.coordinates;
    const marker = new Marker({ element, anchor: this.anchor() }).setLngLat([longitude, latitude]);
    const popup = popupTemplate && Popup
      ? this.mountPopup(marker, element, popupTemplate, Popup)
      : null;

    marker.addTo(map);
    this.lastCoordinates = [longitude, latitude];
    this.activeMarker.set({ marker, view, element, popup });

    return () => {
      this.activeMarker.set(null);
      this.lastCoordinates = null;
      marker.remove();
      popup?.destroy();
      view.destroy();
    };
  }

  private mountPopup(
    marker: MapLibreMarker,
    element: HTMLElement,
    template: TemplateRef<CustomMarkerContext>,
    Popup: typeof MapLibrePopup,
  ): PopupBinding {
    const popup = new Popup({
      anchor: 'bottom',
      offset: [0, -this.popupOffset()],
      focusAfterOpen: false,
    });
    const view = signal<MarkerView | null>(null);
    const open = () => {
      const popupView = this.viewContainerRef.createEmbeddedView(template, {
        $implicit: this.feature(),
      });
      // MapLibre opens outside Angular's render pass, so render bindings now.
      popupView.detectChanges();
      popup.setDOMContent(this.contentFrom(popupView));
      view.set(popupView);
      popup.getElement()
        .querySelector<HTMLElement>('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
        ?.focus();
    };
    const close = () => {
      view()?.destroy();
      view.set(null);
    };

    popup.on('open', open);
    popup.on('close', close);
    element.style.cursor = 'pointer';
    element.setAttribute('role', 'button');
    element.tabIndex = 0;
    marker.setPopup(popup);

    return {
      view,
      destroy: () => {
        popup.off('open', open);
        popup.off('close', close);
        close();
      },
    };
  }

  private updateMarker(): void {
    const active = this.activeMarker();
    const feature = this.feature();
    if (!active) {
      return;
    }

    const [longitude, latitude] = feature.geometry.coordinates;
    const lastCoordinates = this.lastCoordinates;
    if (!lastCoordinates || lastCoordinates[0] !== longitude || lastCoordinates[1] !== latitude) {
      active.marker.setLngLat([longitude, latitude]);
      this.lastCoordinates = [longitude, latitude];
    }

    active.view.context.$implicit = feature;
    if (active.popup) {
      const popupView = active.popup.view();
      if (popupView) {
        popupView.context.$implicit = feature;
      }
      const label = this.ariaLabel();
      if (label) {
        active.element.setAttribute('aria-label', label);
      } else {
        active.element.removeAttribute('aria-label');
      }
    }
  }

  private contentFrom(view: MarkerView): HTMLElement {
    const element = this.document.createElement('div');
    for (const node of view.rootNodes) {
      element.append(node);
    }
    return element;
  }
}
