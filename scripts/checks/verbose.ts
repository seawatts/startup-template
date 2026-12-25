// Checks print one line per step unless SEAWATTS_VERBOSE=enabled, which streams
// every step's own output (scripts/checks/core.ts step). Its own module so the
// HTTP and browser journeys can read it without loading core.ts, whose
// receipts folder is fixed when it loads.
export const verbose = () => process.env.SEAWATTS_VERBOSE === 'enabled';
