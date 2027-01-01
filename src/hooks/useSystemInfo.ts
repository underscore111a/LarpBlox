import { useEffect, useState } from "react";
import { backend } from "@/lib/tauri";
import type { SystemInfo } from "@/types";

export function useSystemInfo() {
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      backend
        .getSystemInfo()
        .then((data) => {
          if (alive) {
            setInfo(data);
            setError(null);
          }
        })
        .catch((e) => {
          if (alive) setError(e instanceof Error ? e.message : "Failed to read system info");
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    void load();
    const timer = window.setInterval(load, 5000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  return { info, loading, error };
}
