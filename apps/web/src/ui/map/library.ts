// The map library with its styles, by themselves so that a page fetches both only when
// it draws a map: together they weigh more than all the rest.
import './library.css';

export { Map, Marker, setWorkerUrl } from 'maplibre-gl';
