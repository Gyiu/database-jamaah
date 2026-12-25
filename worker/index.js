import { env } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';
import { setRuntimeSecret } from '../server/auth.js';
import { D1Adapter } from '../server/d1.js';
import { createApp } from '../server/app.js';

const d1Adapter = new D1Adapter(() => env.DB);

const app = createApp(d1Adapter, {
  beforeRoutes: (_req, _res, next) => {
    setRuntimeSecret(env.JWT_SECRET);
    next();
  },
});

const server = app.listen(8080);

export default httpServerHandler(server);
