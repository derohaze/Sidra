import { useCallback, useEffect, useState } from "react";

import { adminApi, AdminApiError } from "@/lib/admin-api";

export function useAdminApi<T>(path: string, enabled = true) {
  const [state, setState] = useState<{ path: string; data?: T; error?: string; loading: boolean }>(() => ({
    path,
    loading: enabled,
  }));
  const [revision, setRevision] = useState(0);

  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!enabled) {
      setState({ path, loading: false });
      return;
    }
    const controller = new AbortController();
    setState((current) => ({
      path,
      data: current.path === path ? current.data : undefined,
      loading: true,
    }));

    adminApi
      .get<T>(path, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ path, data, loading: false });
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          path,
          error: cause instanceof Error ? cause.message : "The request failed.",
          loading: false,
        });
      });

    return () => controller.abort();
  }, [enabled, path, revision]);

  const isCurrentPath = state.path === path;
  return {
    data: isCurrentPath ? state.data : undefined,
    error: isCurrentPath ? state.error : undefined,
    loading: enabled && (!isCurrentPath || state.loading),
    reload,
  };
}

type AdminMutationMethod = "POST" | "PUT" | "PATCH" | "DELETE";

export function useAdminMutation() {
  const [pending, setPending] = useState(false);

  const run = useCallback(
    async <T,>(
      method: AdminMutationMethod,
      path: string,
      body?: unknown,
      auditReason?: string,
    ): Promise<T> => {
      setPending(true);
      try {
        if (method === "POST") return await adminApi.post<T>(path, body, auditReason);
        if (method === "PUT") return await adminApi.put<T>(path, body, auditReason);
        if (method === "PATCH") return await adminApi.patch<T>(path, body, auditReason);
        return await adminApi.delete<T>(path, body, auditReason);
      } finally {
        setPending(false);
      }
    },
    [],
  );

  return { pending, run };
}

export function getAdminApiErrorMessage(error: unknown) {
  if (error instanceof AdminApiError) return error.message;
  return error instanceof Error ? error.message : "The request failed.";
}
