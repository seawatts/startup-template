import { homedir } from 'node:os';
import { join } from 'node:path';
import { debug, defaultLogger } from '@seawatts/logger';
import { RollingFileDestination } from '@seawatts/logger/destinations/rolling-file';

const logDir = join(homedir(), '.seawatts');
defaultLogger.addDestination(
  new RollingFileDestination({
    createDirectory: true,
    filepath: join(logDir, 'seawatts.log'),
    maxFiles: 5,
    maxSize: 10 * 1024 * 1024, // 10MB
    rotationInterval: 60 * 60 * 1000, // 1 hour
  }),
);

import { render } from 'ink';
import { Layout } from './app/layout';
import { parseArgs } from './lib/cli/args';
import { setupDebug } from './lib/cli/debug';
import { setupProcessHandlers } from './lib/cli/process';
import { eventsSent, sendEvent, sendFailure } from './lib/events';
import { useCliStore } from './stores/cli-store';

const log = debug('seawatts:cli');

async function main() {
  try {
    const args = await parseArgs();
    await setupDebug({ isDebugEnabled: args.verbose });
    useCliStore.setState(args);
    sendEvent('cli_started', { command: args.command, version: args.version });

    setupProcessHandlers();

    log('Starting CLI', {
      command: args.command,
      debug: args.verbose,
      version: args.version,
    });

    const renderInstance = render(<Layout />, {
      debug: args.verbose,
    });

    log('Waiting for CLI to exit...');
    await renderInstance.waitUntilExit();
    log('Cleanup after CLI exit...');
    renderInstance.cleanup();
  } catch (error) {
    log('Global error:', error);
    try {
      sendFailure(error);
    } catch (error) {
      log('Error reporting the failure:', error);
    }
  } finally {
    log('Cleanup in finally...');
    await eventsSent();
    setTimeout(() => {
      process.exit(1);
    }, 0);
  }
}

void main();
