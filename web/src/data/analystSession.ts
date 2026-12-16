import {
  WORKSPACE_KEY,
  emptyWorkspace,
  parseViewQuery,
  readWorkspace,
  serializeViewQuery,
  serializeWorkspace,
  type AnalystWorkspace,
  type AppMode,
  type ViewState,
} from "@/domain/analystWorkspace";
import type { Vertical } from "@/domain/schema";

export interface AnalystSession {
  view: ViewState;
  workspace: AnalystWorkspace;
}

const serverSession: AnalystSession = {
  view: { mode: "deal", vertical: "ALL", region: "ALL", anchorIds: [], cluster: "", q: "" },
  workspace: emptyWorkspace(),
};

let clientSession: AnalystSession | null = null;
const listeners = new Set<() => void>();

export function subscribeSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getServerSession(): AnalystSession {
  return serverSession;
}

export function resetAnalystSession(): void {
  clientSession = null;
}

function loadClient(): AnalystSession {
  const view: ViewState = {
    ...serverSession.view,
    ...parseViewQuery(new URLSearchParams(window.location.search)),
  };
  if (!view.mode) view.mode = "deal";
  if (!view.vertical) view.vertical = "ALL";
  if (!view.region) view.region = "ALL";
  if (!view.anchorIds) view.anchorIds = [];
  if (!view.cluster) view.cluster = "";
  if (view.q === undefined) view.q = "";
  return { view, workspace: readWorkspace(window.localStorage) ?? emptyWorkspace() };
}

export function getClientSession(): AnalystSession {
  if (typeof window === "undefined") return serverSession;
  if (!clientSession) clientSession = loadClient();
  return clientSession;
}

function commit(next: AnalystSession): void {
  clientSession = next;
  window.localStorage.setItem(WORKSPACE_KEY, serializeWorkspace(next.workspace));
  const search = serializeViewQuery(next.view);
  window.history.replaceState(null, "", search ? `${window.location.pathname}?${search}` : window.location.pathname);
  for (const listener of listeners) listener();
}

export function patchSession(patch: { view?: Partial<ViewState>; workspace?: Partial<AnalystWorkspace> }): void {
  const current = getClientSession();
  commit({
    view: { ...current.view, ...patch.view },
    workspace: { ...current.workspace, ...patch.workspace },
  });
}

export function bindWorkspace<Key extends keyof AnalystWorkspace>(key: Key) {
  return (next: AnalystWorkspace[Key] | ((current: AnalystWorkspace[Key]) => AnalystWorkspace[Key])) => {
    const current = getClientSession().workspace[key];
    const value = typeof next === "function" ? (next as (value: AnalystWorkspace[Key]) => AnalystWorkspace[Key])(current) : next;
    patchSession({ workspace: { [key]: value } });
  };
}

export function bindView<Key extends keyof ViewState>(key: Key) {
  return (next: ViewState[Key]) => patchSession({ view: { [key]: next } });
}

export type { AppMode, Vertical };
