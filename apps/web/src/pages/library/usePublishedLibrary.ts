import { catalogueQuery } from "../../practice/catalogue";
import { useEffect, useRef, useState } from "react";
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
  // Apply keystrokes synchronously. Navigation can lag behind rapid input,
  // so publish the normalized URL only when the search itself is ready.
  const [searchState, setSearchState] = useState(() =>
    parseLibrarySearchParams(params),
  );
  const lastUrl = useRef(params.toString());
  const ready = useAppSelector((state) => state.auth.authChecked);
  const q = useDebouncedValue(searchState.q.trim(), 300);
  const pending = q !== searchState.q.trim();
  const url = params.toString();
  const navigating = lastUrl.current !== url;
  useEffect(() => {
    if (lastUrl.current !== url) {
      lastUrl.current = url;
      setSearchState(parseLibrarySearchParams(new URLSearchParams(url)));
      return;
    }
    if (pending) return;
    const next = buildLibrarySearchParams({ ...searchState, q });
    if (next.toString() !== url) {
      lastUrl.current = next.toString();
      setParams(next, { replace: true, preventScrollReset: true });
    }
  }, [url, pending, q, searchState, setParams]);
  const query = useGetTasksQuery(
    {
      ...catalogueQuery,
      q: q || undefined,
      language: searchState.language ?? undefined,
      skill_domain: searchState.skill_domain ?? undefined,
      tags: searchState.tags,
      difficulty_min: searchState.difficulty_min ?? undefined,
      difficulty_max: searchState.difficulty_max ?? undefined,
      sort: searchState.sort,
    },
    { skip: !ready || pending || navigating },
  );
  const isSearchPending = !ready || pending || navigating || query.isFetching;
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
