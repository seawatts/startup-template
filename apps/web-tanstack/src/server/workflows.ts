import { wireWorkflows } from '@seawatts/api/workflows/wire';
import { definePlugin } from 'nitro';

// Published domain events and schedules start workflows, as in the Next
// app's instrumentation.ts.
export default definePlugin(() => {
  void wireWorkflows();
});
