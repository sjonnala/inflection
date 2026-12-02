import readerJson from "../data/reader.json";
import { getScenario } from "../data/registry";

export const reader = () => getScenario("reader");
export const quibi = () => getScenario("quibi");
export const amazon = () => getScenario("amazon");
export const fedex = () => getScenario("fedex");
export const uber = () => getScenario("uber");
export const stadia = () => getScenario("stadia");
export const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export const rawReader = (): Record<string, unknown> => clone(readerJson) as Record<string, unknown>;
