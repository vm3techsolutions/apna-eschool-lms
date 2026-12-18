// Single centralized API client. All calls are relative /api paths (proxied to the Express API).
import axios from "axios";

export const http = axios.create({ baseURL: "/api", withCredentials: true });

export function errorMessage(err) {
  const d = err?.response?.data || err?.data;
  if (d?.detail) return typeof d.detail === "string" ? d.detail : "Request failed";
  return err?.message || "Something went wrong";
}

export const api = {
  get: (url, params) => http.get(url, { params }).then((r) => r.data),
  post: (url, body, cfg) => http.post(url, body, cfg).then((r) => r.data),
  put: (url, body) => http.put(url, body).then((r) => r.data),
  patch: (url, body) => http.patch(url, body).then((r) => r.data),
  del: (url) => http.delete(url).then((r) => r.data),
  upload: (kind, file) => {
    const fd = new FormData();
    fd.append("file", file);
    return http.post(`/uploads?kind=${kind}`, fd).then((r) => r.data);
  },
};
