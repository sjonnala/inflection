// Runs the sensitivity tornado in ONE reused Web Worker (QA fix 5: no worker re-instantiation, so repeated
// tornado runs make zero new worker fetches), with a synchronous fallback for tests and old browsers.
import { tornado, type TornadoRequest, type TornadoResult } from "../engine/tornado";

interface Envelope {
  id: number;
  result: TornadoResult;
}

/** Minimal worker surface the client needs; lets tests inject a fake. */
export interface TornadoWorkerLike {
  onmessage: ((ev: MessageEvent<Envelope>) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
  postMessage(msg: { id: number; req: TornadoRequest }): void;
}

type Factory = () => TornadoWorkerLike;

const defaultFactory: Factory = () =>
  new Worker(new URL("../engine/tornado.worker.ts", import.meta.url), { type: "module" }) as unknown as TornadoWorkerLike;

let factory: Factory | null = typeof Worker === "undefined" ? null : defaultFactory;
let worker: TornadoWorkerLike | null = null;
let created = 0;
let nextId = 1;
const pending = new Map<number, { req: TornadoRequest; resolve: (r: TornadoResult) => void }>();

function failAll(): void {
  worker = null;
  for (const [id, p] of pending) {
    pending.delete(id);
    p.resolve(tornado(p.req));
  }
}

function getWorker(): TornadoWorkerLike | null {
  if (worker || !factory) return worker;
  try {
    worker = factory();
    created++;
  } catch {
    factory = null;
    return null;
  }
  worker.onmessage = (ev) => {
    const p = pending.get(ev.data.id);
    if (!p) return;
    pending.delete(ev.data.id);
    p.resolve(ev.data.result);
  };
  worker.onerror = () => failAll();
  return worker;
}

export function runTornado(req: TornadoRequest): Promise<TornadoResult> {
  const w = getWorker();
  if (!w) return Promise.resolve(tornado(req));
  return new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, { req, resolve });
    w.postMessage({ id, req });
  });
}

/** Test seam: swap the worker factory (null = synchronous fallback) and reset the singleton. */
export function setTornadoWorkerFactory(f: Factory | null): void {
  worker = null;
  created = 0;
  pending.clear();
  factory = f;
}

/** How many workers this page has created (stays at 1 however many tornado runs). */
export function tornadoWorkersCreated(): number {
  return created;
}
