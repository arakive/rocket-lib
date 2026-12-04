import { redirectOpenFreeMapRequest } from './openfreemap-request';

describe('redirectOpenFreeMapRequest', () => {
  it('uses the backup endpoint for OpenFreeMap TileJSON and vector tiles', () => {
    expect(redirectOpenFreeMapRequest('https://tiles.openfreemap.org/planet')).toEqual({
      url: 'https://tiles.openfreemap.org/backup_planet',
    });
    expect(redirectOpenFreeMapRequest('https://tiles.openfreemap.org/planet/latest/15/16570/12657.pbf')).toEqual({
      url: 'https://tiles.openfreemap.org/backup_planet/latest/15/16570/12657.pbf',
    });
  });

  it('leaves other URLs unchanged', () => {
    for (const url of [
      'https://tiles.openfreemap.org/styles/liberty',
      'https://tiles.openfreemap.org/backup_planet',
      'https://tiles.openfreemap.org/planetary',
      'https://example.com/planet',
    ]) {
      expect(redirectOpenFreeMapRequest(url)).toEqual({ url });
    }
  });
});
