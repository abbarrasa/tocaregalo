import type { ExportedHandler } from '@cloudflare/workers-types';
import { runScheduledApplication } from './bootstrap/create-scheduled-application.ts';
import { handleHttpApplication } from './bootstrap/http-application.ts';
import type { Env } from './bootstrap/environment.ts';

export type { Env } from './bootstrap/environment.ts';

export default {
  async scheduled(_controller, env) {
    await runScheduledApplication(env);
  },
  async fetch(request, env, context) {
    return handleHttpApplication(request, env, context);
  },
} satisfies ExportedHandler<Env>;
