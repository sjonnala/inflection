// Web Worker entry: runs the sensitivity tornado off the main thread so the fan chart stays under 20 ms.
// One long-lived worker serves every request; each reply carries the request id back.
// Uses only the worker global scope (no DOM, no React). The synchronous fallback lives in src/state.
import { tornado, type TornadoRequest, type TornadoResult } from "./tornado";

interface Envelope {
  id: number;
  req: TornadoRequest;
}

interface WorkerScope {
  onmessage: ((ev: MessageEvent<Envelope>) => void) | null;
  postMessage(msg: { id: number; result: TornadoResult }): void;
}

const scope = self as unknown as WorkerScope;
scope.onmessage = (ev) => {
  scope.postMessage({ id: ev.data.id, result: tornado(ev.data.req) });
};
