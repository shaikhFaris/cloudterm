import type { Server as HttpServer } from 'node:http';
import { Server, type ServerOptions } from 'socket.io';
import { registerConnectionHandlers } from './sockets/connection-handler';
import { authenticateSocket, authorizeLabSocket } from './sockets/authorization';
import { env, getFrontendOrigin } from './config/validateEnvs';
import { io } from 'socket.io-client';

export function createSocketServer(
  httpServer: HttpServer,
  options: Partial<ServerOptions> = {},
): Server {
  const origin = getFrontendOrigin();
  const io = new Server(httpServer, {
    ...options,
    cors: { origin: [origin], credentials: true },
    allowRequest: (req, callback) => callback(null, req.headers.origin === origin),
    connectionStateRecovery: undefined,
    maxHttpBufferSize: 16_384,
  });
  io.use(authenticateSocket);
  io.use(authorizeLabSocket);
  io.on('connection', registerConnectionHandlers);
  return io;
}

export function createK8sManagerSocket(workspaceId: string) {
  return io(env.K8S_MANAGER_URL, {
    autoConnect: false,
    auth: { apiKey: env.SHARED_KEY, workspaceId },
    transports: ['websocket'],
    reconnection: false,
    timeout: 5_000,
  });
}
