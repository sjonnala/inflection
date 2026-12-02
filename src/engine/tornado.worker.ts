// Web Worker entry: runs the sensitivity tornado off the main thread so the fan chart stays under 20 ms.
// Uses only the worker global scope (no DOM, no React). The synchronous fallback lives in src/state.
import { tornado, type TornadoRequest, type TornadoResult } from "./tornado";

interface WorkerScope {
  onmessage: ((ev: MessageEvent<TornadoRequest>) => void) | null;
  postMessage(msg: TornadoResult): void;
}

const scope = self as unknown as WorkerScope;
scope.onmessage = (ev) => {
  scope.postMessage(tornado(ev.data));
};
