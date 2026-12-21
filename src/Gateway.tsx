import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";
import { Network } from "lucide-react";
export function Gateway() {
  const [address, set] = useState(""),
    [message, say] = useState(""),
    [busy, wait] = useState(false);
  async function test() {
    wait(true);
    say("");
    try {
      const result = await invoke<{ address: string; times: number[] }>(
        "gateway",
        { confirm: address || null },
      );
      const t = result.times;
      if (!address) set(result.address);
      else
        say(
          t.length
            ? t.length +
                "/10 replies · " +
                Math.min(...t) +
                "–" +
                Math.max(...t) +
                " ms · mean " +
                (t.reduce((a, b) => a + b, 0) / t.length).toFixed(1) +
                " ms"
            : "No replies. Your gateway may filter ICMP.",
        );
    } catch (e) {
      set("");
      say(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <section className="sessionCard panel">
      <div className="scope">
        <Network />
        Local network check
      </div>
      <p>
        Find the private IPv4 gateway, then send ten ICMP probes to that
        address. Missing replies alone cannot establish game packet loss or
        server ping.
      </p>
      <button disabled={busy} onClick={test}>
        {busy ? "Checking…" : address ? "Test " + address : "Find gateway"}
      </button>
      <p role="status">{message}</p>
    </section>
  );
}
