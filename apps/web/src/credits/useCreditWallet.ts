import { skipToken } from "@reduxjs/toolkit/query";
import { useGetStudioCreditsQuery } from "../store/api";
import { useAppSelector } from "../store/hooks";

export function useCreditWallet({
  enabled = true,
  order,
  refreshOnEntry = true,
}: { enabled?: boolean; order?: string; refreshOnEntry?: boolean } = {}) {
  const owner = useAppSelector((state) => state.auth.userId);
  return useGetStudioCreditsQuery(
    owner && enabled ? { owner, order } : skipToken,
    {
      // The header stays mounted across navigation. Recheck the quote when
      // entering practice or checkout even if that subscription is still live.
      refetchOnMountOrArgChange: refreshOnEntry,
      refetchOnFocus: true,
      refetchOnReconnect: true,
    },
  );
}
