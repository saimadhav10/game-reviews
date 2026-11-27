import { useEffect, useState } from "react";
import { api, errorMessage, json } from "./lib/api";
import { useResource } from "./lib/useResource";
import { Alert, Button } from "./components";

interface SyncStatus {
  status: string;
  phase?: string;
  total?: number;
  checked?: number;
  added?: number;
  writesToday?: number;
  dailyWriteBudget: number;
  catalogTotal: number;
  nextRunAt?: number;
  error?: string;
  enabled: boolean;
}
const labels: Record<string, string> = {
  "not-started": "Ready to expand your catalog",
  running: "Importing main games",
  paused: "Import paused",
  retrying: "Waiting to retry",
  "waiting-for-daily-allowance": "Continuing with the next daily allowance",
  "storage-limit": "Paused at the free storage reserve",
  complete: "Catalog import complete",
};
export function CatalogSyncPanel({ onBatch }: { onBatch: () => void }) {
  const sync = useResource<SyncStatus>("/admin/catalog/sync");
  const [automatic, setAutomatic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const timer = setInterval(sync.reload, 15000);
    return () => clearInterval(timer);
  }, [sync.reload]);
  useEffect(() => {
    if (!automatic) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      try {
        const status = await api<SyncStatus>(
          "/admin/catalog/sync/run",
          json("POST"),
        );
        if (cancelled) return;
        sync.setData(status);
        onBatch();
        if (status.status === "running") timer = setTimeout(tick, 5000);
        else setAutomatic(false);
      } catch (err) {
        if (!cancelled) {
          setError(errorMessage(err));
          setAutomatic(false);
        }
      }
    }
    timer = setTimeout(tick, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [automatic, onBatch, sync.setData]);
  async function control(action: "start" | "pause") {
    setBusy(true);
    setError("");
    if (action === "pause") setAutomatic(false);
    try {
      const status = await api<SyncStatus>(
        `/admin/catalog/sync/${action}`,
        json("POST"),
      );
      sync.setData(status);
      if (
        action === "start" &&
        !["complete", "waiting-for-daily-allowance", "storage-limit"].includes(
          status.status,
        )
      )
        setAutomatic(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const data = sync.data;
  return (
    <section
      className="panel catalog-sync"
      aria-labelledby="catalog-sync-title"
    >
      <div className="panel-bar">
        <span id="catalog-sync-title">Expand the main-game catalog</span>
        <span>
          {data
            ? (labels[data.status] ?? data.status)
            : "Checking import status"}
        </span>
      </div>
      <div className="form-body">
        <p>
          Import main games for PC, Mac, Linux, Android and iOS, plus popular
          games on other platforms. DLC, mods, bundles, editions and expansions
          are excluded.
        </p>
        {data && (
          <div className="catalog-sync-stats" aria-live="polite">
            <span>
              <strong>{data.catalogTotal.toLocaleString()}</strong> games
              available
            </span>
            {data.total !== undefined && (
              <span>
                <strong>{data.total.toLocaleString()}</strong> provider entries
                in scope
              </span>
            )}
            {data.added !== undefined && (
              <span>
                <strong>{data.added.toLocaleString()}</strong> added by this
                import
              </span>
            )}
          </div>
        )}
        <p className="muted">
          Major titles are imported first. The import continues in the
          background after you close this page and resumes after daily allowance
          pauses. Existing reviews and ratings are preserved.
        </p>
        {data?.nextRunAt && data.nextRunAt > Date.now() ? (
          <p className="muted">
            Next attempt: {new Date(data.nextRunAt).toLocaleString()}.
          </p>
        ) : null}
        {(error || sync.error || data?.error) && (
          <Alert type="error">{error || sync.error || data?.error}</Alert>
        )}
        <div className="form-actions">
          <Button
            disabled={
              busy ||
              sync.loading ||
              automatic ||
              data?.status === "waiting-for-daily-allowance" ||
              data?.status === "storage-limit"
            }
            onClick={() => void control("start")}
          >
            {busy
              ? "Updating..."
              : automatic
                ? "Importing..."
                : data?.status === "complete"
                  ? "Check for new games"
                  : data?.status === "not-started"
                    ? "Start catalog import"
                    : "Continue importing now"}
          </Button>
          {data?.enabled && data.status !== "complete" && (
            <Button
              className="white"
              disabled={busy}
              onClick={() => void control("pause")}
            >
              Pause import
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
