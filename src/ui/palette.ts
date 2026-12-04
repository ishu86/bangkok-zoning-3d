import type { FloorUse } from '../engine/types';

export const USE_COLOURS: Record<FloorUse, string> = {
  residential: '#ecdcbc',
  parking: '#9aa1ab',
  lobby: '#7a5230',
  office: '#5b8db8',
  hotel: '#a2678f',
};

export const USE_LABELS: Record<FloorUse, string> = {
  residential: 'Residential',
  parking: 'Parking',
  lobby: 'Lobby',
  office: 'Office',
  hotel: 'Hotel',
};
