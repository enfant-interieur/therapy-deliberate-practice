import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import {
  progressSchema,
  type PracticeProgress,
  type PracticeMarker,
} from "@deliberate/shared";
import { mergeProgress } from "./participation";

// Optional progress sync has its own request lifecycle. A slow connection
// must not delay feedback, completed attempts or spendable credit refreshes.
export const progressApi = createApi({
  reducerPath: "progressApi",
  baseQuery: fetchBaseQuery({
    baseUrl: "/api/v1",
    credentials: "same-origin",
    timeout: 4500,
  }),
  tagTypes: ["Participation"],
  endpoints: (builder) => ({
    getPracticeProgress: builder.query<PracticeProgress, string>({
      query: (owner) => ({
        url: "/me/progress",
        headers: { "X-Practice-Owner": owner },
        cache: "no-store",
      }),
      transformResponse: (data: unknown) => progressSchema.parse(data),
      keepUnusedDataFor: 0,
      providesTags: ["Participation"],
      merge: (existing, incoming) => mergeProgress(existing, incoming),
    }),
    recordPracticeActivity: builder.mutation<
      PracticeProgress,
      { owner: string; marker: PracticeMarker }
    >({
      query: ({ owner, marker }) => ({
        url: "/me/progress",
        method: "POST",
        headers: { "X-Practice-Owner": owner },
        body: marker,
        // At midnight, the API returns the current day's counts with 409.
        validateStatus: (response) => response.ok || response.status === 409,
      }),
      transformResponse: (data: unknown) => progressSchema.parse(data),
    }),
  }),
});

export const { useGetPracticeProgressQuery } = progressApi;
