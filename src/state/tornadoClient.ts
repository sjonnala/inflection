// Runs the sensitivity tornado in a Web Worker when one is available, with a synchronous fallback
// (tests, very old browsers). Keeps the main-thread fan chart under the 20 ms budget.
import { tornado, type TornadoRequest, type TornadoResult } from "../engine/tornado";

export function runTornado(req: TornadoRequest): Promise<TornadoResult> {
  if (typeof Worker === "undefined") return Promise.resolve(tornado(req));
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("../engine/tornado.worker.ts", import.meta.url), { type: "module" });
    } catch {
      resolve(tornado(req));
      return;
    }
    worker.onmessage = (ev: MessageEvent<TornadoResult>) => {
      resolve(ev.data);
      worker.terminate();
    };
    worker.onerror = () => {
      worker.terminate();
      resolve(tornado(req));
    };
    worker.postMessage(req);
  });
}
