import { useCallback, useEffect, useState } from "react";

import { adminApi, AdminApiError } from "@/lib/admin-api";

export function useAdminApi<T>(path: string, enabled = true) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(undefined);

    adminApi
      .get<T>(path, controller.signal)
      .then(setData)
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "The request failed.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [enabled, path, revision]);

  return { data, error, loading, reload };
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
