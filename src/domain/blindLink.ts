// GS-805 zero-backend Blind Chair invite links. A link names a disguised dossier only by the slug of its codename
// (?blind=summit-study-systems) plus an optional role (&role=turnaround_cfo): never a real case id, company name or
// year, so the URL is as spoiler-free as the screen. Pure functions: no React, DOM, window or storage; the app layer
// passes in the location search string and the page URL.
import { isBlindCaseId, type BlindCaseId } from "./blindChair";
import { ROLE_IDS, type RoleId } from "./character";

/** The minimum a resolver needs to know about one disguised dossier. */
export interface BlindAliasEntry {
  caseId: BlindCaseId;
  codename: string;
}

export interface BlindLinkTarget {
  caseId: BlindCaseId;
  alias: string;
  roleId: RoleId | null;
}

/** "Summit Study Systems" -> "summit-study-systems"; "Polyglot Pulse Inc." -> "polyglot-pulse-inc". */
export const blindAlias = (codename: string): string =>
  codename.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export const isRoleId = (v: string | null | undefined): v is RoleId => !!v && (ROLE_IDS as readonly string[]).includes(v);

/** The raw ?blind= and ?role= values of a query string (leading "?" optional), trimmed and lower-cased. */
export function readBlindParams(search: string): { alias: string | null; role: string | null } {
  const q = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const clean = (v: string | null): string | null => (v === null || v.trim() === "" ? null : v.trim().toLowerCase());
  return { alias: clean(q.get("blind")), role: clean(q.get("role")) };
}

/**
 * Resolves a query string to a dossier, or null. Only a codename slug resolves: a real case id such as ?blind=netflix
 * is refused, so a link can never carry a real name. An unknown or malformed role is dropped, not fatal.
 */
export function resolveBlindLink(search: string, dossiers: readonly BlindAliasEntry[]): BlindLinkTarget | null {
  const { alias, role } = readBlindParams(search);
  if (!alias) return null;
  const hit = dossiers.find((d) => blindAlias(d.codename) === alias);
  if (!hit || !isBlindCaseId(hit.caseId)) return null;
  return { caseId: hit.caseId, alias, roleId: isRoleId(role) ? role : null };
}

/**
 * The shareable invite: the page URL with its query and hash replaced by ?blind=<alias>[&role=<roleId>].
 * Works for any host and base path (the Pages build serves under /inflection/).
 */
export function blindInviteUrl(pageUrl: string, alias: string, roleId: RoleId | null): string {
  const cut = pageUrl.search(/[?#]/);
  const base = cut === -1 ? pageUrl : pageUrl.slice(0, cut);
  const q = new URLSearchParams({ blind: alias });
  if (roleId) q.set("role", roleId);
  return `${base}?${q.toString()}`;
}
