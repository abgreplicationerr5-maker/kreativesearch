"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { getBrowserSupabase, hasBrowserSupabase } from "@/lib/supabase/browser";
import { SETTINGS_KEY } from "@/lib/localHistory";
import type { UserSettings } from "@/lib/types";
import { DEFAULT_SETTINGS, sanitizeSettings } from "@/lib/utils";

export type ToastTone = "success" | "error" | "info";

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface AppContextValue {
  user: User | null;
  session: Session | null;
  authReady: boolean;
  settings: UserSettings;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  toast: (message: string, tone?: ToastTone) => void;
  toasts: ToastItem[];
  dismissToast: (id: number) => void;
  getAccessToken: () => Promise<string | null>;
  refreshUser: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const settingsRef = useRef<UserSettings>(DEFAULT_SETTINGS);
  const syncedUserRef = useRef<string | null>(null);
  const toastIdRef = useRef(1);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, tone: ToastTone = "success") => {
      const id = toastIdRef.current++;
      setToasts((current) => [...current.slice(-2), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((current) => current.filter((t) => t.id !== id));
      }, 3400);
    },
    []
  );

  // Load local settings first (works for logged-out visitors).
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const next = sanitizeSettings(parsed, DEFAULT_SETTINGS);
        settingsRef.current = next;
        setSettings(next);
      }
    } catch {
      // ignore malformed local settings
    }
  }, []);

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    if (!hasBrowserSupabase()) return null;
    try {
      const supabase = getBrowserSupabase();
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token ?? null;
    } catch {
      return null;
    }
  }, []);

  const refreshUser = useCallback(async () => {
    if (!hasBrowserSupabase()) return;
    try {
      const supabase = getBrowserSupabase();
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        setUser(data.user);
        setSession((current) => (current ? { ...current, user: data.user } : current));
      }
    } catch {
      // ignore
    }
  }, []);

  const signOut = useCallback(async () => {
    if (!hasBrowserSupabase()) return;
    try {
      await getBrowserSupabase().auth.signOut();
      syncedUserRef.current = null;
      setUser(null);
      setSession(null);
      toast("Logged out of KreativeSearch", "info");
    } catch {
      toast("Could not log out. Please try again.", "error");
    }
  }, [toast]);

  // Auth session tracking
  useEffect(() => {
    if (!hasBrowserSupabase()) {
      setAuthReady(true);
      return;
    }
    const supabase = getBrowserSupabase();
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data.session);
        setUser(data.session?.user ?? null);
        setAuthReady(true);
      })
      .catch(() => {
        if (active) setAuthReady(true);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      setAuthReady(true);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // Sync settings when a user logs in: server settings win; otherwise push local settings.
  useEffect(() => {
    if (!authReady) return;
    if (!user || !session) {
      if (!user) syncedUserRef.current = null;
      return;
    }
    if (syncedUserRef.current === user.id) return;
    syncedUserRef.current = user.id;

    (async () => {
      try {
        const token = await getAccessToken();
        if (!token) return;
        const res = await fetch("/api/settings", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = (await res.json()) as { settings: UserSettings | null };
        if (json.settings) {
          settingsRef.current = json.settings;
          setSettings(json.settings);
          try {
            window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(json.settings));
          } catch {
            // ignore
          }
        } else {
          await fetch("/api/settings", {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ settings: settingsRef.current }),
          });
        }
      } catch {
        syncedUserRef.current = null;
      }
    })();
  }, [authReady, user, session, getAccessToken]);

  const updateSettings = useCallback(
    async (patch: Partial<UserSettings>) => {
      const next = sanitizeSettings({ ...settingsRef.current, ...patch }, settingsRef.current);
      settingsRef.current = next;
      setSettings(next);
      try {
        window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage failures
      }
      if (!user) {
        toast("Settings saved on this device", "success");
        return;
      }
      try {
        const token = await getAccessToken();
        if (!token) throw new Error("no session");
        const res = await fetch("/api/settings", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ settings: next }),
        });
        if (!res.ok) throw new Error("save failed");
        toast("Settings saved to your account", "success");
      } catch {
        toast("Saved on this device. Account sync failed.", "error");
      }
    },
    [user, getAccessToken, toast]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      user,
      session,
      authReady,
      settings,
      updateSettings,
      toast,
      toasts,
      dismissToast,
      getAccessToken,
      refreshUser,
      signOut,
    }),
    [
      user,
      session,
      authReady,
      settings,
      updateSettings,
      toast,
      toasts,
      dismissToast,
      getAccessToken,
      refreshUser,
      signOut,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
