import { invoke } from "@tauri-apps/api/core";
import { Network } from "lucide-react";
import { useState } from "react";
import { NoticeText } from "./app/Notices";
import { describeProblem } from "./app/problems.mjs";
import type { Notice } from "./app/types";

type GatewayResult = { address: string; times: number[] };

function summarize(times: number[]) {
  if (!times.length)
    return "No replies. Some routers ignore these tests, so this alone doesn’t mean a problem.";
  const average = times.reduce((sum, time) => sum + time, 0) / times.length;
  return `${times.length} of 10 replies · ${Math.min(...times)}–${Math.max(...times)} ms · average ${average.toFixed(1)} ms`;
}

/** Finds the router first. Nothing is sent until the user confirms its address. */
export function Gateway() {
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  async function check() {
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await invoke<GatewayResult>("gateway", {
        confirm: address || null,
      });
      if (address) setNotice({ message: summarize(result.times) });
      else setAddress(result.address);
    } catch (error) {
      setAddress("");
      setNotice(describeProblem(error, "gateway"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="sessionCard panel">
      <div className="scope">
        <Network />
        Local network check
      </div>
      <p>
        Finds your router, then sends it ten small test packets. This checks the
        link between this PC and your router. It can’t measure ping or packet
        loss to a game server.
      </p>
      <button disabled={busy} onClick={check}>
        {busy ? "Checking…" : address ? "Test " + address : "Find router"}
      </button>
      <div role="status">{notice && <NoticeText notice={notice} />}</div>
    </section>
  );
}
