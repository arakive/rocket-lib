const PLANET_URL = 'https://tiles.openfreemap.org/planet';
const BACKUP_URL = 'https://tiles.openfreemap.org/backup_planet';

/** Use OpenFreeMap's equivalent tile endpoint when a client blocks /planet. */
export function redirectOpenFreeMapRequest(url: string): { url: string } {
  if (!url.startsWith(PLANET_URL)) {
    return { url };
  }

  const suffix = url.slice(PLANET_URL.length);
  if (suffix === '' || suffix.startsWith('/') || suffix.startsWith('?')) {
    return { url: `${BACKUP_URL}${suffix}` };
  }

  return { url };
}
