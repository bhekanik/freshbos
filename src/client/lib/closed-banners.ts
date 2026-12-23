/**
 * Which introduction blocks the member closed, kept on the server so they stay closed on every
 * device (GET/POST /api/closed-banners, src/server/ops/closed-banners.ts, #1287).
 */
import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiSend } from "./api";
import { writeQueryData } from "./query-cache";
import { readStorage, removeStorage } from "./storage";

const QUERY_KEY = ["closed-banners"];

export function useClosedBanner(id: string) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => apiGet<{ data: string[] }>("/api/closed-banners").then((r) => r.data),
    staleTime: 5 * 60_000,
    meta: { silentError: true },
  });
  const { mutate: close } = useMutation({
    mutationFn: () => apiSend<{ data: string[] }>("/api/closed-banners", "POST", { id }),
    // Gone at once; the server's answer replaces it.
    onMutate: () =>
      writeQueryData(qc, QUERY_KEY, [...(qc.getQueryData<string[]>(QUERY_KEY) ?? []), id]),
    onSuccess: (r) => {
      removeStorage(`bosbooks:onboard:${id}`);
      return writeQueryData(qc, QUERY_KEY, r.data);
    },
  });

  // Closed in this browser before the move to the server: bring it along, once.
  const closedHere = readStorage(`bosbooks:onboard:${id}`, `fb:onboard:${id}`) === "1";
  const bringAlong = closedHere && query.isSuccess;
  useEffect(() => {
    if (bringAlong) close();
  }, [bringAlong, close]);

  // Nothing while it loads, so a closed block never flashes.
  return { closed: closedHere || query.isPending || Boolean(query.data?.includes(id)), close };
}
