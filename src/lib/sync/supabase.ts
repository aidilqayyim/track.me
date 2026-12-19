// Supabase client for the upload queue. URL and key come only from .env.
import { createClient } from "@supabase/supabase-js";
import { toUpsertNodeParams } from "@/lib/sync/rows";
import type { Remote, RemoteResult } from "@/lib/sync/uploader";

type PgResult = {
  error: { code?: string; message: string } | null;
  status: number;
};

function toResult(r: PgResult): RemoteResult {
  return r.error ? { error: { code: r.error.code, status: r.status, message: r.error.message } } : { error: null };
}

// A thrown exception (network down, timeout) has no code, so it classifies as "retry".
async function safely(call: () => PromiseLike<PgResult>): Promise<RemoteResult> {
  try {
    return toResult(await call());
  } catch (e) {
    return { error: { message: e instanceof Error ? e.message : String(e) } };
  }
}

/** Null when either .env value is missing (sync stays off). */
export function createRemote(): Remote | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;
  if (!url || !key) return null;
  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return {
    upsertNode: (n) => safely(() => supabase.rpc("upsert_node", toUpsertNodeParams(n))),
    insertPositions: (rows) =>
      safely(() =>
        supabase
          .from("positions")
          .upsert(rows, { onConflict: "node_id,packet_id,recorded_at", ignoreDuplicates: true }),
      ),
    insertAlerts: (rows) =>
      safely(() => supabase.from("alerts").upsert(rows, { onConflict: "node_id,raised_at", ignoreDuplicates: true })),
    insertMessages: (rows) =>
      safely(() =>
        supabase.from("messages").upsert(rows, { onConflict: "sender_node_id,packet_id", ignoreDuplicates: true }),
      ),
    // Its own update: an ignored duplicate never overwrites status (section 7).
    updateMessageStatus: (m) =>
      safely(() =>
        supabase
          .from("messages")
          .update({ status: m.status })
          .eq("sender_node_id", m.sender_node_id)
          .eq("packet_id", m.packet_id),
      ),
    // Its own update: an ignored duplicate never overwrites resolved_at (section 7).
    resolveAlert: (a) =>
      safely(() =>
        supabase
          .from("alerts")
          .update({ resolved_at: a.resolved_at })
          .eq("node_id", a.node_id)
          .eq("raised_at", a.raised_at),
      ),
  };
}
