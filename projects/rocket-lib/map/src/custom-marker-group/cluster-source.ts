import type { FeatureCollection, GeoJsonProperties, Point } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap, MapSourceDataEvent } from 'maplibre-gl';
import type { CustomMarkerFeature } from '../custom-marker/custom-marker';

const sourceFeatureId = '__rocket_custom_marker_group_id';

export interface VisibleFeature {
  key: string;
  kind: 'point' | 'cluster';
  feature: CustomMarkerFeature;
}

/** Owns MapLibre's clustered source and translates its visible features into marker data. */
export class ClusterSource {
  private readonly layerId: string;
  private data: FeatureCollection<Point, GeoJsonProperties>;
  private destroyed = false;

  constructor(
    private readonly map: MapLibreMap,
    private readonly sourceId: string,
    private readonly radius: number,
    data: FeatureCollection<Point, GeoJsonProperties>,
    private readonly resolvePoint: (id: string) => CustomMarkerFeature | undefined,
    private readonly onVisible: (features: VisibleFeature[]) => void,
  ) {
    this.layerId = `${sourceId}-query`;
    this.data = data;
    if (map.isStyleLoaded()) {
      this.mount();
    } else {
      map.once('style.load', this.mount);
    }
  }

  update(data: FeatureCollection<Point, GeoJsonProperties>): void {
    this.data = data;
    const source = this.map.getSource(this.sourceId);
    if (source?.type === 'geojson') {
      void (source as GeoJSONSource).setData(this.sourceData());
    }
  }

  async expand(feature: CustomMarkerFeature): Promise<void> {
    const id = feature.properties?.['cluster_id'];
    const source = this.map.getSource(this.sourceId);
    if (this.destroyed || source?.type !== 'geojson' || typeof id !== 'number') return;
    const zoom = await (source as GeoJSONSource).getClusterExpansionZoom(id);
    if (!this.destroyed) {
      const [longitude, latitude] = feature.geometry.coordinates;
      this.map.easeTo({ center: [longitude, latitude], zoom });
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.map.off('style.load', this.mount);
    this.map.off('sourcedata', this.onData);
    this.map.off('moveend', this.render);
    this.map.off('idle', this.render);
    if (this.map.getLayer(this.layerId)) this.map.removeLayer(this.layerId);
    if (this.map.getSource(this.sourceId)) this.map.removeSource(this.sourceId);
  }

  private readonly mount = (): void => {
    if (this.destroyed) return;
    this.map.addSource(this.sourceId, {
      type: 'geojson',
      data: this.sourceData(),
      cluster: true,
      clusterRadius: this.radius,
    });
    // The invisible layer makes the current zoom's features queryable.
    this.map.addLayer({
      id: this.layerId,
      type: 'circle',
      source: this.sourceId,
      paint: { 'circle-radius': 1, 'circle-opacity': 0, 'circle-stroke-opacity': 0 },
    });
    this.map.on('sourcedata', this.onData);
    this.map.on('moveend', this.render);
    this.map.on('idle', this.render);
    this.render();
  };

  private readonly onData = (event: MapSourceDataEvent): void => {
    if (event.sourceId === this.sourceId && event.isSourceLoaded) this.render();
  };

  private readonly render = (): void => {
    if (this.destroyed || !this.map.getLayer(this.layerId)) return;
    const visible = new Map<string, VisibleFeature>();
    for (const feature of this.map.queryRenderedFeatures({ layers: [this.layerId] })) {
      if (feature.geometry.type !== 'Point') continue;
      const clusterId = feature.properties?.['cluster_id'];
      if (typeof clusterId === 'number') {
        const key = `cluster:${clusterId}`;
        visible.set(key, {
          key,
          kind: 'cluster',
          feature: {
            type: 'Feature',
            id: clusterId,
            geometry: feature.geometry,
            properties: feature.properties,
          },
        });
      } else {
        const id = String(feature.properties?.[sourceFeatureId]);
        const original = this.resolvePoint(id);
        if (original) {
          const key = `point:${id}`;
          visible.set(key, { key, kind: 'point', feature: original });
        }
      }
    }
    this.onVisible([...visible.values()]);
  };

  private sourceData(): FeatureCollection<Point, GeoJsonProperties> {
    return {
      type: 'FeatureCollection',
      features: this.data.features.map((feature) => ({
        ...feature,
        properties: { ...feature.properties, [sourceFeatureId]: String(feature.id) },
      })),
    };
  }
}
