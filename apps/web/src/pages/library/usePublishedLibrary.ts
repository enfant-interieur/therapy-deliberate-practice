import { useCallback, useMemo, type SetStateAction } from "react";
import { useSearchParams } from "react-router-dom";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useGetTasksQuery } from "../../store/api";
import { useAppSelector } from "../../store/hooks";
import {
  type LibrarySearchState,
  buildLibrarySearchParams,
  parseLibrarySearchParams,
} from "./searchState";

// The index route owns the only catalogue subscription. Start it while the
// lazy page loads, after the initial account cache reset has completed.
export function usePublishedLibrary() {
  const [params, setParams] = useSearchParams();
  // Use the URL as the source of truth, including Back and Forward. Preserve
  // the space after a word while typing. Only the request uses trimmed text.
  const searchState = useMemo(() => {
    const parsed = parseLibrarySearchParams(params);
    const input = params.get("q");
    if (input && input.trim() === parsed.q) parsed.q = input;
    return parsed;
  }, [params]);
  const setSearchState = useCallback(
    (update: SetStateAction<LibrarySearchState>) => {
      const next = typeof update === "function" ? update(searchState) : update;
      setParams(buildLibrarySearchParams(next), {
        replace: true,
        preventScrollReset: true,
      });
    },
    [searchState, setParams],
  );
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
