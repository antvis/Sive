import { app } from 'electron';
import { init } from '@posthog/electron/main';
import log from './log';

const POSTHOG_PROJECT_TOKEN = 'phc_wpsYmPbWC54KqHzBJCwwDGyr43CDaayTNoWmM6Np8pQA';
const POSTHOG_HOST = 'https://us.i.posthog.com';

export function initializeAnalytics() {
  if (!app.isPackaged) return;

  try {
    const posthog = init({
      projectToken: POSTHOG_PROJECT_TOKEN,
      host: POSTHOG_HOST,
      captureAppLifecycleEvents: false,
      disableRemoteConfig: true,
      disableRemoteFeatureFlags: true,
      flushAt: 1,
      onError: (error) =>
        log.warn('PostHog request failed.', error instanceof Error ? error.name : 'UnknownError'),
    });

    posthog.capture('app_started', { os_arch: process.arch });
  } catch (error) {
    log.warn('Failed to initialize PostHog.', error instanceof Error ? error.name : 'UnknownError');
  }
}
