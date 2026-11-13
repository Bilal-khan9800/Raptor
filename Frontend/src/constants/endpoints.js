export const EMPTY_ENDPOINT = Object.freeze({
  mode: 'node',
  stopId: '',
  stopName: '',
  coords: null,
  address: '',
  placeId: null,
});

export function createEmptyEndpoint(mode = 'node') {
  return { ...EMPTY_ENDPOINT, mode };
}

export const ORIGIN_COLOR = '#22c55e';
export const DESTINATION_COLOR = '#ef4444';
