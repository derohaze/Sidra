import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { adminApi } from "@/lib/admin-api";
import { useAdminApi } from "@/lib/use-admin-api";

describe("useAdminApi", () => {
  it("does not expose one record while a different record path is loading", async () => {
    let resolveNewRecord!: (record: { id: string }) => void;
    vi.spyOn(adminApi, "get").mockImplementation(<T,>(path: string) => {
      if (path === "/users/new") {
        return new Promise<T>((resolve) => {
          resolveNewRecord = resolve as (record: { id: string }) => void;
        });
      }
      return Promise.resolve({ id: "old" } as T);
    });

    const { result, rerender } = renderHook(({ path }) => useAdminApi<{ id: string }>(path), {
      initialProps: { path: "/users/old" },
    });
    await waitFor(() => expect(result.current.data?.id).toBe("old"));

    rerender({ path: "/users/new" });
    expect(result.current).toMatchObject({ data: undefined, loading: true });

    await act(async () => resolveNewRecord({ id: "new" }));
    expect(result.current.data?.id).toBe("new");
  });
});
