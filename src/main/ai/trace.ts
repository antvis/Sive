import { DevToolsTelemetry } from '@ai-sdk/devtools';
import { APICallError, registerTelemetry } from 'ai';
import { devLog } from '../util/dev-log';

export function initializeDevTools() {
  const devtools = DevToolsTelemetry();
  // DevTools leaves the current step open when a stream is cancelled.
  devtools.onAbort ??= ({ callId, reason }) =>
    devtools.onError?.({ callId, error: reason ?? new Error('Request aborted') });

  registerTelemetry(devtools, {
    // Successful retries hide earlier provider failures from the final step.
    async executeLanguageModelCall({ functionId, modelId, execute }) {
      try {
        return await execute();
      } catch (error) {
        if (APICallError.isInstance(error) && error.isRetryable) {
          devLog?.warn('model.attempt.failed', { functionId, modelId, statusCode: error.statusCode });
        }
        throw error;
      }
    },
  });
}
