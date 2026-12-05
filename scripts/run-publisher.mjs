import { runPublisher } from './publish-request.mjs';

try {
  await runPublisher();
} catch {
  // The publisher reports a sanitized reason and recovery action to the summary.
  process.exitCode = 1;
}
