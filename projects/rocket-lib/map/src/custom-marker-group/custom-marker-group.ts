import { DOCUMENT } from '@angular/common';
import {
  booleanAttribute,
  contentChild,
  Directive,
  effect,
  type EmbeddedViewRef,
  inject,
  input,
  signal,
  TemplateRef,
  untracked,
  ViewContainerRef,
} from '@angular/core';
import type { FeatureCollection, GeoJsonProperties, Point } from 'geojson';
import type {
  Map as MapLibreMap,
  Marker as MapLibreMarker,
  MarkerOptions,
  Popup as MapLibrePopup,
} from 'maplibre-gl';
import type { CustomMarkerContext, CustomMarkerFeature } from '../custom-marker/custom-marker';
import { RocketMapRef } from '../map-ref';
import { ClusterSource, type VisibleFeature } from './cluster-source';

let nextGroupId = 0;

type MarkerView = EmbeddedViewRef<CustomMarkerContext>;
type MarkerKind = 'point' | 'cluster';

interface MarkerRecord {
  kind: MarkerKind;
  feature: CustomMarkerFeature;
  marker: MapLibreMarker;
  element: HTMLElement;
  view: MarkerView | null;
  popupView: MarkerView | null;
  coordinates: readonly [number, number];
  destroy(): void;
}

interface MountedGroup {
  collection: FeatureCollection;
  map: MapLibreMap;
  Marker: typeof MapLibreMarker;
  Popup: typeof MapLibrePopup | null;
  markerTemplate: TemplateRef<CustomMarkerContext>;
  clusterTemplate: TemplateRef<CustomMarkerContext> | undefined;
  popupTemplate: TemplateRef<CustomMarkerContext> | undefined;
  clustered: boolean;
  anchor: NonNullable<MarkerOptions['anchor']>;
  popupOffset: number;
  multiplePopup: boolean;
  records: Map<string, MarkerRecord>;
  openPopups: Set<MapLibrePopup>;
  features: Map<string, CustomMarkerFeature>;
  clusters?: ClusterSource;
}

/** Renders a GeoJSON collection as Angular HTML markers, with optional clustering. */
@Directive({
  selector: 'rocket-custom-marker-group',
})
export class CustomMarkerGroup {
  private readonly mapRef = inject(RocketMapRef);
  private readonly viewContainerRef = inject(ViewContainerRef);
  private readonly document = inject(DOCUMENT);
  private readonly sourceId = `rocket-custom-marker-group-${nextGroupId++}`;
  private readonly mounted = signal<MountedGroup | null>(null);

  readonly geojson = input.required<FeatureCollection>();
  readonly markerTemplate = contentChild<TemplateRef<CustomMarkerContext>>('marker');
  readonly popupTemplate = contentChild<TemplateRef<CustomMarkerContext>>('popup');
  readonly clusterTemplate = contentChild<TemplateRef<CustomMarkerContext>>('cluster');
  readonly cluster = input(false, { transform: booleanAttribute });
  readonly clusterRadius = input(50);
  readonly multiplePopup = input(false, { transform: booleanAttribute });
  readonly popupOffset = input(0);
  readonly anchor = input<NonNullable<MarkerOptions['anchor']>>('center');
  /** Accessible name for a point marker with a popup. */
  readonly ariaLabel = input<(feature: CustomMarkerFeature) => string>();

  constructor() {
    effect((onCleanup) => {
      const map = this.mapRef.map();
      const Marker = this.mapRef.markerConstructor();
      const Popup = this.mapRef.popupConstructor();
      const markerTemplate = this.markerTemplate();
      const popupTemplate = this.popupTemplate();
      const clusterTemplate = this.clusterTemplate();
      const clustered = this.cluster();
      const clusterRadius = this.clusterRadius();
      const multiplePopup = this.multiplePopup();
      const anchor = this.anchor();
      const popupOffset = this.popupOffset();

      if (!map || !Marker || !markerTemplate || (popupTemplate && !Popup)) {
        return;
      }

      const collection = untracked(() => this.geojson());
      const initial = this.normalized(collection);
      const state: MountedGroup = {
        collection, map, Marker, Popup, markerTemplate, popupTemplate, clusterTemplate,
        clustered, multiplePopup, anchor, popupOffset,
        records: new Map(), openPopups: new Set(), features: this.featureIndex(initial),
      };
      this.mounted.set(state);

      if (clustered) {
        state.clusters = untracked(() => new ClusterSource(
          map,
          this.sourceId,
          clusterRadius,
          initial,
          (id) => state.features.get(id),
          (visible) => this.reconcile(state, visible, this.ariaLabel()),
        ));
      } else {
        untracked(() => this.reconcile(state, this.pointDescriptors(initial), this.ariaLabel()));
      }

      this.fitBounds(map, initial);
      onCleanup(() => this.unmount(state));
    });

    effect(() => {
      const collection = this.geojson();
      const state = this.mounted();
      if (!state || state.collection === collection) {
        return;
      }

      untracked(() => {
        state.collection = collection;
        const data = this.normalized(collection);
        state.features = this.featureIndex(data);
        if (state.clustered) {
          state.clusters?.update(data);
          this.refreshVisiblePoints(state, this.ariaLabel());
        } else {
          this.reconcile(state, this.pointDescriptors(data), this.ariaLabel());
        }
      });
    });

    effect(() => {
      const label = this.ariaLabel();
      const state = this.mounted();
      if (!state) return;
      for (const record of state.records.values()) {
        if (record.kind === 'point' && state.popupTemplate) {
          record.element.setAttribute('aria-label', this.pointLabel(record.feature, label));
        }
      }
    });
  }

  private pointDescriptors(data: FeatureCollection<Point, GeoJsonProperties>): VisibleFeature[] {
    return data.features.map((feature) => ({
      key: `point:${feature.id}`,
      kind: 'point',
      feature,
    }));
  }

  private reconcile(
    state: MountedGroup,
    visible: VisibleFeature[],
    label: ((feature: CustomMarkerFeature) => string) | undefined,
  ): void {
    const keys = new Set<string>();
    for (const item of visible) {
      keys.add(item.key);
      const existing = state.records.get(item.key);
      if (existing) {
        this.updateRecord(existing, item.feature, label);
      } else {
        state.records.set(item.key, this.createRecord(state, item, label));
      }
    }
    for (const [key, record] of state.records) {
      if (!keys.has(key)) {
        record.destroy();
        state.records.delete(key);
      }
    }
  }

  private createRecord(
    state: MountedGroup,
    item: VisibleFeature,
    label?: (feature: CustomMarkerFeature) => string,
  ): MarkerRecord {
    const template = item.kind === 'cluster' ? state.clusterTemplate : state.markerTemplate;
    const view = template
      ? this.viewContainerRef.createEmbeddedView(template, { $implicit: item.feature })
      : null;
    view?.detectChanges();
    const element = view ? this.contentFrom(view) : this.defaultCluster(item.feature);
    const [longitude, latitude] = item.feature.geometry.coordinates;
    const marker = new state.Marker({ element, anchor: state.anchor })
      .setLngLat([longitude, latitude]);
    let removeInteraction: (() => void) | null = null;
    const record: MarkerRecord = {
      kind: item.kind,
      feature: item.feature,
      marker,
      element,
      view,
      popupView: null,
      coordinates: [longitude, latitude],
      destroy: () => {
        marker.remove();
        removeInteraction?.();
        record.popupView?.destroy();
        view?.destroy();
      },
    };

    removeInteraction = item.kind === 'cluster'
      ? this.bindCluster(state, record)
      : this.bindPopup(state, record, label);
    marker.addTo(state.map);
    return record;
  }

  private bindPopup(
    state: MountedGroup,
    record: MarkerRecord,
    label?: (feature: CustomMarkerFeature) => string,
  ): (() => void) | null {
    const { popupTemplate, Popup } = state;
    if (!popupTemplate || !Popup) {
      return null;
    }
    const popup = new Popup({
      anchor: 'bottom',
      offset: [0, -state.popupOffset],
      closeOnClick: !state.multiplePopup,
      focusAfterOpen: false,
    });
    const open = () => {
      if (!state.multiplePopup) {
        for (const other of state.openPopups) {
          if (other !== popup) other.remove();
        }
      }
      state.openPopups.add(popup);
      const view = this.viewContainerRef.createEmbeddedView(popupTemplate, {
        $implicit: record.feature,
      });
      view.detectChanges();
      popup.setDOMContent(this.contentFrom(view));
      record.popupView = view;
      popup.getElement()
        .querySelector<HTMLElement>('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
        ?.focus();
    };
    const close = () => {
      state.openPopups.delete(popup);
      record.popupView?.destroy();
      record.popupView = null;
    };
    popup.on('open', open);
    popup.on('close', close);
    record.element.style.cursor = 'pointer';
    record.element.setAttribute('role', 'button');
    record.element.tabIndex = 0;
    record.element.setAttribute('aria-label', this.pointLabel(record.feature, label));
    record.marker.setPopup(popup);
    return () => {
      popup.off('open', open);
      popup.off('close', close);
      close();
    };
  }

  private bindCluster(state: MountedGroup, record: MarkerRecord): () => void {
    const activate = () => void state.clusters?.expand(record.feature);
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        activate();
      }
    };
    record.element.style.cursor = 'pointer';
    record.element.setAttribute('role', 'button');
    record.element.tabIndex = 0;
    record.element.setAttribute('aria-label', this.clusterLabel(record.feature));
    record.element.addEventListener('click', activate);
    record.element.addEventListener('keydown', keydown);
    return () => {
      record.element.removeEventListener('click', activate);
      record.element.removeEventListener('keydown', keydown);
    };
  }

  private updateRecord(
    record: MarkerRecord,
    feature: CustomMarkerFeature,
    label?: (feature: CustomMarkerFeature) => string,
  ): void {
    const featureChanged = record.feature !== feature;
    record.feature = feature;
    const [longitude, latitude] = feature.geometry.coordinates;
    if (record.coordinates[0] !== longitude || record.coordinates[1] !== latitude) {
      record.marker.setLngLat([longitude, latitude]);
      record.coordinates = [longitude, latitude];
    }
    if (featureChanged && record.view) {
      record.view.context.$implicit = feature;
      record.view.detectChanges();
    } else if (featureChanged && record.kind === 'cluster') {
      record.element.textContent = String(feature.properties?.['point_count_abbreviated'] ?? '?');
    }
    if (featureChanged && record.popupView) {
      record.popupView.context.$implicit = feature;
      record.popupView.detectChanges();
    }
    if (record.kind === 'cluster') {
      record.element.setAttribute('aria-label', this.clusterLabel(feature));
    } else if (record.element.getAttribute('role') === 'button') {
      record.element.setAttribute('aria-label', this.pointLabel(feature, label));
    }
  }

  private refreshVisiblePoints(
    state: MountedGroup,
    label?: (feature: CustomMarkerFeature) => string,
  ): void {
    for (const record of state.records.values()) {
      if (record.kind === 'point' && record.feature.id !== undefined) {
        const feature = state.features.get(String(record.feature.id));
        if (feature) this.updateRecord(record, feature, label);
      }
    }
  }

  private normalized(collection: FeatureCollection): FeatureCollection<Point, GeoJsonProperties> {
    const features: CustomMarkerFeature[] = [];
    collection.features.forEach((feature, index) => {
      if (feature.geometry?.type !== 'Point') return;
      const propertyId = feature.properties?.['id'];
      const id = feature.id
        ?? (typeof propertyId === 'string' || typeof propertyId === 'number' ? propertyId : index);
      features.push({ ...feature, id, geometry: feature.geometry });
    });
    return { type: 'FeatureCollection', features };
  }

  private featureIndex(data: FeatureCollection<Point, GeoJsonProperties>): Map<string, CustomMarkerFeature> {
    return new Map(data.features.map((feature) => [String(feature.id), feature]));
  }

  private fitBounds(map: MapLibreMap, data: FeatureCollection<Point, GeoJsonProperties>): void {
    if (!data.features.length) return;
    let west = Infinity;
    let south = Infinity;
    let east = -Infinity;
    let north = -Infinity;
    for (const feature of data.features) {
      const [longitude, latitude] = feature.geometry.coordinates;
      west = Math.min(west, longitude);
      south = Math.min(south, latitude);
      east = Math.max(east, longitude);
      north = Math.max(north, latitude);
    }
    map.fitBounds([
      [west, south],
      [east, north],
    ], { padding: 40, duration: 1500 });
  }

  private defaultCluster(feature: CustomMarkerFeature): HTMLElement {
    const element = this.document.createElement('div');
    element.className = 'rocket-custom-marker-cluster';
    element.textContent = String(feature.properties?.['point_count_abbreviated'] ?? '?');
    return element;
  }

  private clusterLabel(feature: CustomMarkerFeature): string {
    return `Acercar grupo de ${feature.properties?.['point_count'] ?? 0} marcadores`;
  }

  private pointLabel(
    feature: CustomMarkerFeature,
    label?: (feature: CustomMarkerFeature) => string,
  ): string {
    return label?.(feature)
      ?? `Abrir información de ${feature.properties?.['name'] ?? feature.id ?? 'marcador'}`;
  }

  private contentFrom(view: MarkerView): HTMLElement {
    const element = this.document.createElement('div');
    for (const node of view.rootNodes) element.append(node);
    return element;
  }

  private unmount(state: MountedGroup): void {
    if (this.mounted() === state) this.mounted.set(null);
    state.clusters?.destroy();
    for (const record of state.records.values()) record.destroy();
    state.records.clear();
    state.openPopups.clear();
  }
}
