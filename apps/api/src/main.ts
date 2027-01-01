import { loadEnv } from '@fgos/config';
import { createApp } from './create-app.js';

const env = loadEnv();
const app = await createApp(env);
await app.listen(env.API_PORT, '0.0.0.0');
