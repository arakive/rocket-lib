# RocketLib

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.2.0.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the library, run:

```bash
ng build rocket-lib
```

This command will compile your project, and the build artifacts will be placed in the `dist/` directory.

### Publishing the library

Every push to `develop` runs `.github/workflows/publish-npm.yml`. If the version in
`projects/rocket-lib/package.json` is not already on npm, the workflow installs
dependencies, runs the library tests, builds the library, then stages `dist/rocket-lib` on npm.
Review the staged package in npm's **Staged Packages** tab and approve it with 2FA to
make the new version publicly available.
Update that version in the same change you merge into `develop` for each release.
npm versions cannot be published twice.

Before the first automated release, configure a **GitHub Actions trusted publisher**
in the npm settings for `@arakive/ngx-rocket-ui` with these values:

- Organization or user: `arakive`
- Repository: `rocket-lib`
- Workflow filename: `publish-npm.yml`
- Environment name: leave empty
- Allowed actions: leave direct `npm publish` disabled; `npm stage publish` is allowed

If an existing trusted publisher allows direct publishing, remove it in npm and
create a new stage-only configuration; npm does not edit existing trust settings.
The workflow uses npm's OIDC authentication, so no npm publish token is needed in
GitHub Secrets. Create the trusted publisher shortly before merging the first new
version; npm requires its first successful publication within two days of setup.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.

## Mapa: instalación en una aplicación Angular

El mapa se importa desde `@arakive/ngx-rocket-ui/map`. La librería declara `maplibre-gl` como _peer dependency_: la aplicación debe tener instalada una versión compatible. Además, MapLibre necesita estilos globales y un worker servido como archivo estático.

```mermaid
flowchart LR
  A[Aplicación Angular] --> B[Instala librería y maplibre-gl]
  A --> C[Importa CSS global de MapLibre]
  A --> D[Copia worker y shared a assets]
  B --> E[rocket-map]
  C --> E
  D --> F[assets/maplibre-gl-worker.mjs]
  E -->|configura la URL del worker| F
```

### Pasos en la aplicación consumidora

1. Instala la librería y MapLibre GL JS 6:

   ```bash
   pnpm add @arakive/ngx-rocket-ui maplibre-gl@^6.16.0
   ```

2. Añade el CSS de MapLibre al archivo global de estilos de la aplicación (por ejemplo, `src/styles.css`):

   ```css
   @import 'maplibre-gl/dist/maplibre-gl.css';
   ```

3. En `angular.json`, dentro de `projects.<nombre-de-la-app>.architect.build.options.assets`, añade estas entradas junto a los assets existentes:

   ```json
   [
     {
       "glob": "maplibre-gl-worker.mjs",
       "input": "node_modules/maplibre-gl/dist",
       "output": "assets"
     },
     {
       "glob": "maplibre-gl-shared.mjs",
       "input": "node_modules/maplibre-gl/dist",
       "output": "assets"
     }
   ]
   ```

   Los dos archivos deben quedar en la misma carpeta: algunas versiones de MapLibre 6 cargan `maplibre-gl-shared.mjs` desde el worker. `RocketMap` usa por defecto `assets/maplibre-gl-worker.mjs`, por lo que no hace falta configurar su URL en la aplicación. Si sirves los archivos en otra ruta, cambia el input `workerUrl` del mapa y usa la misma URL en todos los mapas de la aplicación.

4. Importa el componente en una vista standalone y dale una altura:

   ```ts
   import { Component } from '@angular/core';
   import { RocketMap } from '@arakive/ngx-rocket-ui/map';

   @Component({
     selector: 'app-location-view',
     imports: [RocketMap],
     template: '<rocket-map style="height: 24rem" [center]="[-3.7038, 40.4168]" [zoom]="11" />',
   })
   export class LocationView {}
   ```

El mapa tiene una altura mínima de `16rem`, comienza centrado en Sabadell (`[2.1085358, 41.5463476]`, en orden `[longitud, latitud]`) con zoom `2` y muestra los controles de navegación por defecto. Si no se configura ningún estilo, usa [Liberty de OpenFreeMap](https://openfreemap.org/quick_start/), un mapa de calles basado en datos de OpenStreetMap que no requiere clave. Sus teselas se descargan de OpenFreeMap, por lo que la aplicación necesita conexión a ese servicio para mostrar el mapa base. Las peticiones de `/planet` se dirigen a `/backup_planet`, el endpoint equivalente de OpenFreeMap, para evitar bloqueos de filtros del navegador.

Para usar un estilo base propio en todos los mapas, añade el token `ROCKET_MAP_STYLE` a los `providers` de tu `app.config.ts`:

```ts
import { ApplicationConfig } from '@angular/core';
import { ROCKET_MAP_STYLE } from '@arakive/ngx-rocket-ui/map';

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: ROCKET_MAP_STYLE, useValue: 'https://maps.example.com/styles/streets/style.json' },
  ],
};
```

El token acepta una URL o un objeto de estilo compatible con MapLibre. El input `mapStyle` de un `<rocket-map>` tiene prioridad sobre el token, por ejemplo `<rocket-map [mapStyle]="miEstilo" />`. El estilo se aplica al crear el mapa; para cambiarlo después, utiliza la API de MapLibre sobre la instancia expuesta por `RocketMapRef`.

`RocketMapRef` expone el mapa mediante una signal: vale `null` hasta que se crea la instancia de MapLibre y vuelve a `null` al destruir el componente.

`RocketMarker` añade un punto como capa GeoJSON. Sus coordenadas siguen el orden `[longitud, latitud]`:

```ts
import { Component } from '@angular/core';
import { RocketMap, RocketMarker } from '@arakive/ngx-rocket-ui/map';

@Component({
  selector: 'app-markers-view',
  imports: [RocketMap, RocketMarker],
  template: `
    <rocket-map style="height: 24rem">
      <rocket-marker [coordinates]="[-3.7038, 40.4168]" />
      <rocket-marker [coordinates]="[-3.6892, 40.4531]" color="#2563eb" [radius]="9" />
    </rocket-map>
  `,
})
export class MarkersView {}
```

`CustomMarker` permite dibujar un icono HTML con una plantilla Angular. El input `feature` acepta un GeoJSON `Point`; la plantilla recibe el feature como valor implícito. Puedes acceder a sus propiedades directamente o declararlas con `@let`:

```ts
import { Component, signal } from '@angular/core';
import { CustomMarker, RocketMap, type CustomMarkerFeature } from '@arakive/ngx-rocket-ui/map';

@Component({
  selector: 'app-custom-marker-view',
  imports: [RocketMap, CustomMarker],
  template: `
    <rocket-map style="height: 24rem">
      <rocket-custom-marker
        [feature]="place"
        [ariaLabel]="'Abrir detalles de ' + place.properties?.['name']"
      >
        <ng-template #marker let-feature>
          @let properties = feature.properties;
          <div class="place-icon" [class.place-icon--active]="properties?.['active']">
            {{ properties?.['name'] }}
          </div>
        </ng-template>
        <ng-template #popup let-feature>
          <p>{{ feature.properties?.['name'] }}</p>
          <button type="button" (click)="selectedPlace.set(feature)">Ver detalles</button>
        </ng-template>
      </rocket-custom-marker>
    </rocket-map>
  `,
})
export class CustomMarkerView {
  readonly selectedPlace = signal<CustomMarkerFeature | null>(null);
  readonly place: CustomMarkerFeature = {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [-3.7038, 40.4168] },
    properties: { name: 'Madrid', active: true },
  };
}
```

El popup crea su contenido al abrirse y lo destruye al cerrarse. Su plantilla conserva los bindings y eventos de Angular y recibe el feature actualizado. Si el icono no contiene texto visible, usa `ariaLabel` para dar nombre al marcador interactivo.

`CustomMarkerGroup` dibuja una colección GeoJSON de puntos con iconos HTML. `#marker` recibe cada feature como valor implícito; `#cluster` recibe un feature de cluster con `point_count` en sus propiedades. Al pulsar un cluster, el mapa se acerca para mostrar sus puntos. Si se omite `#cluster`, se usa un círculo con el recuento.

```ts
import { Component, signal } from '@angular/core';
import type { FeatureCollection, Point } from 'geojson';
import { CustomMarkerGroup, RocketMap, type CustomMarkerFeature } from '@arakive/ngx-rocket-ui/map';

@Component({
  selector: 'app-places',
  imports: [RocketMap, CustomMarkerGroup],
  template: `
    <rocket-map style="height: 24rem">
      <rocket-custom-marker-group
        [geojson]="places()"
        [ariaLabel]="placeLabel"
        cluster
        [clusterRadius]="60"
        multiplePopup
        anchor="bottom"
      >
        <ng-template #marker let-feature>
          <div class="place-icon">{{ feature.properties?.['name'] }}</div>
        </ng-template>
        <ng-template #cluster let-feature>
          <div class="place-cluster">{{ feature.properties?.['point_count'] }}</div>
        </ng-template>
        <ng-template #popup let-feature>
          <button type="button" (click)="select(feature)">Abrir {{ feature.properties?.['name'] }}</button>
        </ng-template>
      </rocket-custom-marker-group>
    </rocket-map>
  `,
})
export class PlacesView {
  readonly places = signal<FeatureCollection<Point>>({ type: 'FeatureCollection', features: [] });
  readonly placeLabel = (feature: CustomMarkerFeature) =>
    `Abrir ${feature.properties?.['name'] ?? 'punto'}`;

  select(feature: CustomMarkerFeature): void {
    // Abre el detalle en tu aplicación.
  }
}
```

`geojson` admite nuevas colecciones: los puntos que conservan el mismo `feature.id` actualizan posición, icono y popup abierto sin recrear el marcador. Para conservar esa identidad, asigna un ID único y estable a cada punto. Si no hay ID, se usa `properties.id` o el índice. `#popup` se crea al abrirse y se destruye al cerrarse. `multiplePopup`, `popupOffset`, `cluster` y `clusterRadius` funcionan como en `RocketMarkerGroup`. El estilo de cada icono se controla desde las plantillas HTML; las opciones `layer`, `color` y `radius` de las capas MapLibre no se aplican a iconos HTML.
