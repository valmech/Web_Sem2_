import { createApi, fakeBaseQuery } from '@reduxjs/toolkit/query/react'
import * as api from './contract'
import type { ResourceFilters, ResourceInput } from './contract'

type ApiFailure = { status: number; data: { error: { code?: string; message: string; fields?: Record<string, string> } } }

async function query<T>(work: () => Promise<T>) {
  try {
    return { data: await work() }
  } catch (cause) {
    if (cause instanceof api.ApiError) {
      return { error: { status: cause.status, data: { error: { code: cause.code, message: cause.message, fields: cause.fields } } } as ApiFailure }
    }
    return { error: { status: 0, data: { error: { message: 'Не вдалося виконати запит до API.' } } } as ApiFailure }
  }
}

export const fitnessApi = createApi({
  reducerPath: 'fitnessApi',
  baseQuery: fakeBaseQuery<ApiFailure>(),
  tagTypes: ['Meta', 'Category', 'Resource', 'ResourceList', 'Booking', 'Summary'],
  endpoints: (build) => ({
    getMeta: build.query<api.FitnessMeta, void>({ queryFn: () => query(api.getMeta), providesTags: ['Meta'] }),
    getCategories: build.query<api.Category[], void>({ queryFn: async () => query(async () => (await api.getCategories()).items), providesTags: ['Category'] }),
    getResources: build.query<api.ResourceList, ResourceFilters>({
      queryFn: (filters) => query(() => api.getResources(filters)),
      providesTags: (result) => [{ type: 'ResourceList' }, ...(result?.items.map(({ id }) => ({ type: 'Resource' as const, id })) ?? [])],
    }),
    getResource: build.query<api.Resource, string>({ queryFn: (id) => query(() => api.getResource(id)), providesTags: (_result, _error, id) => [{ type: 'Resource', id }] }),
    getBookings: build.query<api.Booking[], string>({ queryFn: async (code) => query(async () => (await api.getBookings(code)).items), providesTags: ['Booking'] }),
    getSummary: build.query<api.Summary, void>({ queryFn: () => query(api.getSummary), providesTags: ['Summary'] }),
    createBooking: build.mutation<api.Booking, { resourceId: string; quantity: number; customerCode: string; key: string }>({
      queryFn: (arg) => query(() => api.createBooking(arg.resourceId, arg.quantity, arg.customerCode, arg.key)),
      invalidatesTags: ['ResourceList', 'Resource', 'Booking', 'Summary'],
    }),
    cancelBooking: build.mutation<api.Booking, string>({ queryFn: (id) => query(() => api.cancelBooking(id)), invalidatesTags: ['ResourceList', 'Resource', 'Booking', 'Summary'] }),
    createResource: build.mutation<api.Resource, ResourceInput>({ queryFn: (resource) => query(() => api.createResource(resource)), invalidatesTags: ['ResourceList', 'Resource', 'Summary'] }),
    updateResource: build.mutation<api.Resource, { id: string; expectedVersion: number; changes: Partial<ResourceInput> }>({ queryFn: ({ id, expectedVersion, changes }) => query(() => api.updateResource(id, expectedVersion, changes)), invalidatesTags: (_result, _error, arg) => ['ResourceList', 'Summary', { type: 'Resource', id: arg.id }] }),
    archiveResource: build.mutation<api.Resource, string>({ queryFn: (id) => query(() => api.archiveResource(id)), invalidatesTags: (_result, _error, id) => ['ResourceList', 'Summary', { type: 'Resource', id }] }),
  }),
})

export const {
  useGetMetaQuery, useGetCategoriesQuery, useGetResourceQuery,
  useLazyGetResourceQuery, useLazyGetResourcesQuery, useLazyGetBookingsQuery, useLazyGetSummaryQuery,
  useCreateBookingMutation, useCancelBookingMutation,
  useCreateResourceMutation, useUpdateResourceMutation, useArchiveResourceMutation,
} = fitnessApi
