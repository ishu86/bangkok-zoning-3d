import { setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

if (import.meta.env.PROD) setWorkerUrl(new URL(workerUrl, location.href).href);
