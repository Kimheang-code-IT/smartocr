import type { Api } from "@/lib/api/contracts";
import { MockApiError } from "@/lib/types";

/**
 * Future FastAPI transport (spec §12.1: interfaces only for now).
 *
 * Deliberately NOT implemented: `/api/v1/...` is reserved for the real
 * FastAPI backend (dots.mOCR + vLLM on Vast.ai, PostgreSQL, R2). Any call
 * fails loudly with `not_implemented` so nothing can silently pretend to be
 * a live service. Swapping transport = implement these methods against
 * `/api/v1` and register it in `api-client.ts`.
 */

function notImplemented(operation: string): never {
  throw new MockApiError(
    "not_implemented",
    `"${operation}" requires the FastAPI backend, which is not connected in this frontend-only milestone.`,
    501,
  );
}

function makeHttpApi(): Api {
  const fail = (name: string) => () => notImplemented(name);
  return {
    mode: "mock",
    documents: {
      list: fail("documents.list"),
      get: fail("documents.get"),
      getPath: fail("documents.getPath"),
      listAllFolders: fail("documents.listAllFolders"),
      createFolder: fail("documents.createFolder"),
      upload: fail("documents.upload"),
      rename: fail("documents.rename"),
      move: fail("documents.move"),
      copy: fail("documents.copy"),
      trash: fail("documents.trash"),
      restore: fail("documents.restore"),
      removePermanently: fail("documents.removePermanently"),
      updateExtraction: fail("documents.updateExtraction"),
      searchAll: fail("documents.searchAll"),
    },
    ocr: {
      start: fail("ocr.start"),
      getJob: fail("ocr.getJob"),
      listJobs: fail("ocr.listJobs"),
      listJobsForDocument: fail("ocr.listJobsForDocument"),
      retry: fail("ocr.retry"),
    },
    assistant: {
      listThreads: fail("assistant.listThreads"),
      getThread: fail("assistant.getThread"),
      send: fail("assistant.send"),
    },
    keys: {
      list: fail("keys.list"),
      create: fail("keys.create"),
      revoke: fail("keys.revoke"),
      rotate: fail("keys.rotate"),
    },
    auth: {
      getSession: fail("auth.getSession"),
      listUsers: fail("auth.listUsers"),
      login: fail("auth.login"),
      signup: fail("auth.signup"),
      logout: fail("auth.logout"),
    },
    reports: {
      getReport: fail("reports.getReport"),
      getDashboard: fail("reports.getDashboard"),
      getUsage: fail("reports.getUsage"),
      listActivity: fail("reports.listActivity"),
      listUsageEvents: fail("reports.listUsageEvents"),
    },
    preferences: {
      get: fail("preferences.get"),
      set: fail("preferences.set"),
    },
    admin: {
      listUsers: fail("admin.listUsers"),
      inviteUser: fail("admin.inviteUser"),
      updateRole: fail("admin.updateRole"),
      setDisabled: fail("admin.setDisabled"),
      removeUser: fail("admin.removeUser"),
      listRoles: fail("admin.listRoles"),
      updateRolePermissions: fail("admin.updateRolePermissions"),
      listArchive: fail("admin.listArchive"),
      listAuditLogs: fail("admin.listAuditLogs"),
    },
  };
}

export const httpApi = makeHttpApi();
