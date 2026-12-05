import { useQuery } from "@tanstack/react-query";
import { fetchWeedAdvisories, type WeedAdvisory } from "../lib/api/weeds";

export const WEED_ADVISORIES_KEY = ["weedAdvisories"] as const;

const NONE: WeedAdvisory[] = [];

/** Possible-weeds advisories across every field. Shares one cache entry. */
export function useWeedAdvisories() {
  const q = useQuery({
    queryKey: WEED_ADVISORIES_KEY,
    queryFn: fetchWeedAdvisories,
    staleTime: 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
  });
  return {
    advisories: q.data ?? NONE,
    loading: q.isPending && !q.isError,
    error: q.isError && q.data === undefined,
  };
}
