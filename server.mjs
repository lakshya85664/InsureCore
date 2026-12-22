import { init, app, close } from "./api.mjs";
await init();
const server = app.listen(4200);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => server.close(close));
