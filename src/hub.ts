import { Server } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { events } from "./bus";
import { history } from "./app";
export function hub(server: Server) {
  const ws = new WebSocketServer({ server, path: "/ws", maxPayload: 1024 });
  const sessions = new Map<
    WebSocket,
    { last: number; pending: any[] | null; alive: boolean }
  >();
  const reading = new Map<number, ReturnType<typeof history>>();
  function send(socket: WebSocket, data: any, frame = JSON.stringify(data)) {
    const state = sessions.get(socket);
    if (!state || socket.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > 4e6) return socket.close(1013);
    if (data.type === "ball") {
      if (data.seq <= state.last) return;
      state.last = data.seq;
    }
    socket.send(frame);
  }
  const broadcast = (data: any) => {
    const frame = JSON.stringify(data);
    for (const [socket, state] of sessions) {
      if (state.pending) state.pending.push(data);
      else send(socket, data, frame);
    }
  };
  events.on("event", broadcast);
  ws.on("connection", async (socket, req) => {
    const q = new URL(req.url!, "http://localhost").searchParams;
    const since = Number(q.get("since") || 0);
    if (
      q.get("matchId") !== "demo" ||
      !Number.isSafeInteger(since) ||
      since < 0 ||
      since > 2147483647
    )
      return socket.close(1008);
    const pending: any[] = [];
    const state: { last: number; pending: any[] | null; alive: boolean } = {
      last: since,
      pending,
      alive: true,
    };
    // Subscribe before reading history. A commit in both streams is deduplicated by seq.
    sessions.set(socket, state);
    socket.on("pong", () => (state.alive = true));
    socket.on("close", () => sessions.delete(socket));
    socket.on("error", () => socket.terminate());
    try {
      if (!reading.has(since))
        reading.set(
          since,
          history(since).finally(() => reading.delete(since)),
        );
      for (const ball of await reading.get(since)!) send(socket, ball);
      for (const item of pending) send(socket, item);
      state.pending = null;
    } catch {
      socket.close(1011);
    }
  });
  const ping = setInterval(() => {
    for (const [socket, state] of sessions) {
      if (!state.alive) socket.terminate();
      else {
        state.alive = false;
        socket.ping();
      }
    }
  }, 20000);
  server.on("close", () => {
    clearInterval(ping);
    events.off("event", broadcast);
  });
  return ws;
}
