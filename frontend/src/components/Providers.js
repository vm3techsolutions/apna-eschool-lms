"use client";
import { useEffect, useRef } from "react";
import { Provider, useDispatch, useSelector } from "react-redux";
import { makeStore, setUser, clearUser, setStatus, dismissToast } from "@/store";
import { api } from "@/lib/api";
import { CheckCircle2, AlertCircle, X } from "lucide-react";

function SessionLoader() {
  const dispatch = useDispatch();
  useEffect(() => {
    dispatch(setStatus("loading"));
    api.get("/auth/me").then((d) => dispatch(setUser(d.user))).catch(() => dispatch(clearUser()));
  }, [dispatch]);
  return null;
}

function Toaster() {
  const toasts = useSelector((s) => s.toast);
  const dispatch = useDispatch();
  useEffect(() => {
    const timers = toasts.map((t) => setTimeout(() => dispatch(dismissToast(t.id)), 4000));
    return () => timers.forEach(clearTimeout);
  }, [toasts, dispatch]);
  return (
    <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2" data-testid="toast-region">
      {toasts.map((t) => (
        <div key={t.id} data-testid="toast" className="animate-fade-up flex items-start gap-2 bg-white border border-gray-200 shadow-lg rounded-lg px-4 py-3 text-sm max-w-sm">
          {t.type === "error" ? <AlertCircle className="w-4 h-4 text-red-600 mt-0.5" /> : <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5" />}
          <span className="flex-1">{t.message}</span>
          <button aria-label="Dismiss" onClick={() => dispatch(dismissToast(t.id))}><X className="w-4 h-4 text-gray-400" /></button>
        </div>
      ))}
    </div>
  );
}

export default function Providers({ children }) {
  const store = useRef(null);
  if (!store.current) store.current = makeStore();
  return (
    <Provider store={store.current}>
      <SessionLoader />
      {children}
      <Toaster />
    </Provider>
  );
}
