import { geoEquirectangular, geoGraticule10, geoPath } from 'd3-geo';

// Keep route coordinates fixed; navigation transforms existing paths.
export const worldProjection = geoEquirectangular().scale(1).translate([0, 0]);
export const worldPath = geoPath(worldProjection).digits(6);
export const worldGraticule = worldPath(geoGraticule10()) || '';
