import { failedUpload } from './failed-upload';

/** What already fails, for the next thread that merges to pass on. */
export function standingFailures(): string[] {
  const upload = failedUpload();
  return upload
    ? [
        `✘ The last TestFlight upload failed: ${upload}\nSay so in the project now, then fix it.`,
      ]
    : [];
}
