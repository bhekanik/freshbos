/**
 * Which introduction blocks the member closed, kept on the server so they stay closed on every
 * device (GET/POST /api/closed-banners, src/server/ops/closed-banners.ts, #1287).
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiSend } from "./api";
import { writeQueryData } from "./query-cache";
import { readStorage, removeStorage, writeStorage } from "./storage";

const QUERY_KEY = ["closed-banners"];

export function useClosedBanner(id: string) {
  const qc = useQueryClient();
  const localKey = `bosbooks:onboard:${id}`;
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => apiGet<{ data: string[] }>("/api/closed-banners").then((r) => r.data),
    staleTime: 5 * 60_000,
    meta: { silentError: true },
  });
  const { mutate: close } = useMutation({
    mutationFn: () => apiSend<{ data: string[] }>("/api/closed-banners", "POST", { id }),
    onMutate: () => {
      // Kept here until the server has it: a reload or a lost connection can cut the request off.
      writeStorage(localKey, "1");
      return writeQueryData(qc, QUERY_KEY, [...(qc.getQueryData<string[]>(QUERY_KEY) ?? []), id]);
    },
    onSuccess: (r) => {
      removeStorage(localKey);
      return writeQueryData(qc, QUERY_KEY, r.data);
    },
  });

  // Closed here but not on the server yet (from before the move, or cut off): send it.
  const closedHere = readStorage(localKey, `fb:onboard:${id}`) === "1";
  const [sendOnLoad] = useState(closedHere);
  const send = sendOnLoad && query.isSuccess;
  useEffect(() => {
    if (send) close();
  }, [send, close]);

  // Nothing while it loads, so a closed block never flashes.
  return { closed: closedHere || query.isPending || Boolean(query.data?.includes(id)), close };
}
