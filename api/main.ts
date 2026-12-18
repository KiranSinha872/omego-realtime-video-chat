import { createServer } from "http";
import { initSocket } from "./services/socket";

import { config } from "./config";

const server = createServer((_req, res) => {
  res.writeHead(200, { "content-type": "text/plain" }).end("OK");
});

const io = initSocket(server);

server.listen(config.port, config.host, () => {
  console.log(`[OmeGo] http://${config.host}:${config.port}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    io.close();
    server.close();
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
