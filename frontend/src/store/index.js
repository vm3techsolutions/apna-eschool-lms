import { configureStore, createSlice } from "@reduxjs/toolkit";
import { createApi } from "@reduxjs/toolkit/query/react";
import { http } from "@/lib/api";

// RTK Query over the shared axios client: one generic query + one generic mutation.
const axiosBaseQuery = async ({ url, method = "GET", body, params }) => {
  try {
    const r = await http.request({ url, method, data: body, params });
    return { data: r.data };
  } catch (e) {
    return { error: { status: e.response?.status, data: e.response?.data } };
  }
};

export const apiSlice = createApi({
  reducerPath: "api",
  baseQuery: axiosBaseQuery,
  tagTypes: ["Data"],
  endpoints: (b) => ({
    get: b.query({ query: (arg) => (typeof arg === "string" ? { url: arg } : arg), providesTags: ["Data"] }),
    mutate: b.mutation({ query: (arg) => arg, invalidatesTags: (_r, err) => (err ? [] : ["Data"]) }),
  }),
});
export const { useGetQuery, useMutateMutation } = apiSlice;

const authSlice = createSlice({
  name: "auth",
  initialState: { user: null, status: "idle" },
  reducers: {
    setUser: (s, a) => { s.user = a.payload; s.status = "ready"; },
    clearUser: (s) => { s.user = null; s.status = "ready"; },
    setStatus: (s, a) => { s.status = a.payload; },
  },
});
export const { setUser, clearUser, setStatus } = authSlice.actions;

const toastSlice = createSlice({
  name: "toast",
  initialState: [],
  reducers: {
    push: (s, a) => { s.push({ id: Date.now() + Math.random(), ...a.payload }); },
    dismiss: (s, a) => s.filter((t) => t.id !== a.payload),
  },
});
export const { push: pushToast, dismiss: dismissToast } = toastSlice.actions;

export const makeStore = () =>
  configureStore({
    reducer: { auth: authSlice.reducer, toast: toastSlice.reducer, [apiSlice.reducerPath]: apiSlice.reducer },
    middleware: (gdm) => gdm().concat(apiSlice.middleware),
  });
