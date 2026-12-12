import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useGetTasksQuery } from "../../store/api";
import { useAppSelector } from "../../store/hooks";
import {
  buildLibrarySearchParams,
  parseLibrarySearchParams,
} from "./searchState";

// The index route owns the only catalogue subscription. Start it while the
// lazy page loads, after the initial account cache reset has completed.
export function usePublishedLibrary() {
  const [params, setParams] = useSearchParams();
  const parsed = useMemo(() => parseLibrarySearchParams(params), [params]);
  const [searchState, setSearchState] = useState(parsed);
  const ready = useAppSelector((state) => state.auth.authChecked);
  const q = useDebouncedValue(searchState.q.trim(), 300);
  const pending = q !== searchState.q.trim();
  const query = useGetTasksQuery(
    {
      published: 1,
      q: q || undefined,
      language: searchState.language ?? undefined,
      skill_domain: searchState.skill_domain ?? undefined,
      tags: searchState.tags,
      difficulty_min: searchState.difficulty_min ?? undefined,
      difficulty_max: searchState.difficulty_max ?? undefined,
      sort: searchState.sort,
    },
    { skip: !ready || pending },
  );
  useEffect(() => {
    setSearchState(parsed);
  }, [parsed]);
  useEffect(() => {
    const next = buildLibrarySearchParams(searchState);
    if (next.toString() !== params.toString())
      setParams(next, { replace: true });
  }, [params, searchState, setParams]);

  const isSearchPending = !ready || pending || query.isFetching;
  return {
    searchState,
    setSearchState,
    isSearchPending,
    isLoading: isSearchPending && !query.currentData,
    data: isSearchPending ? [] : (query.currentData ?? []),
    isError: !isSearchPending && query.isError,
    refetch: query.refetch,
  };
}
