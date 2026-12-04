import { analyse } from './analyse';
import { designs } from './designs';
import type { Design, SiteInput } from './types';

export interface DesignsRequest {
  id: number;
  input: SiteInput;
}

export interface DesignsResponse {
  id: number;
  designs: Design[];
}

self.onmessage = (event: MessageEvent<DesignsRequest>) => {
  const { id, input } = event.data;
  let result: Design[] = [];
  try {
    const analysis = analyse(input);
    result = analysis.ok ? designs(analysis) : [];
  } catch (error) {
    console.error(error);
  }
  self.postMessage({ id, designs: result } satisfies DesignsResponse);
};
