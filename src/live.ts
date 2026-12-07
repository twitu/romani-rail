// Optional live status. The core app never needs this.
// Bring-your-own-key: the user pastes their own Railcore key (stored only in
// this browser). Railcore's terms say keys belong on servers, and CORS is not
// documented, so a failure is expected in some setups and is reported plainly.
const KEY = "romani-rail.railcore-key";

export const getKey = (): string => {
  try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; }
};
export const setKey = (v: string) => {
  try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch { /* private mode */ }
};

export interface Live { status: string; delay: number | null; at: string | null; fetched: string; }

export async function fetchLive(trainNo: string): Promise<Live> {
  const key = getKey();
  if (!key) throw new Error("Add a Railcore key in About to check live status.");
  let res: Response;
  try {
    res = await fetch(`https://ir.railcore.tech/v1/trains/${encodeURIComponent(trainNo)}/live`, { headers: { "X-RailCore-Key": key } });
  } catch {
    throw new Error("The browser blocked the request (likely CORS). Live status needs a small proxy for this provider.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) throw new Error(body?.error?.message ?? body?.error?.code ?? `Live service answered ${res.status}.`);
  const d = body.data;
  return {
    status: d.status_text ?? d.status ?? "Unknown",
    delay: typeof d.delay_minutes === "number" ? d.delay_minutes : null,
    at: d.current_station_name ?? null,
    fetched: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
  };
}
