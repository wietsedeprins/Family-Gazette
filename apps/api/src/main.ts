import { loadApiEnv } from '@fgos/config';
import { createApp } from './create-app.js';

const env = loadApiEnv();
const app = await createApp(env);
await app.listen(env.API_PORT, '0.0.0.0');
