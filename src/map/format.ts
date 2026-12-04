import { raiNganWah } from '../ui/format';

export const squareMetres = (value: number) => Math.round(value).toLocaleString('en-US') + ' m²';

export const metres = (value: number) => (Math.round(value * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' m';

export const trimmedMetres = (value: number) => String(Math.round(value * 10) / 10);

export const areaWithRai = (areaM2: number) => squareMetres(areaM2) + ' · ' + raiNganWah(areaM2) + ' rai';
