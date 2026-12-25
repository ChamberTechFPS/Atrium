import { Cpu, Gpu, MemoryStick, Monitor, type LucideIcon } from "lucide-react";
import type { Hardware } from "./types";

export type HardwarePart = {
  icon: LucideIcon;
  label: string;
  value: string;
  detail: string;
};

/** The four parts people recognize their PC by. An empty value means the scan couldn't read it. */
export function hardwareParts(hw: Hardware): HardwarePart[] {
  const gpu = hw.gpus[0];
  return [
    {
      icon: Cpu,
      label: "Processor",
      value: hw.cpu,
      detail: hw.cores ? `${hw.cores} cores · ${hw.threads} threads` : "",
    },
    {
      icon: Gpu,
      label: "Graphics",
      value: gpu?.name ?? "",
      detail: gpu?.driver ? "Driver " + gpu.driver : "Driver unavailable",
    },
    {
      icon: MemoryStick,
      label: "Memory",
      value: hw.ramGb ? hw.ramGb + " GB" : "",
      detail: "Installed memory",
    },
    {
      icon: Monitor,
      label: "Display",
      value: hw.width && hw.height ? `${hw.width} × ${hw.height}` : "",
      detail: hw.refresh ? hw.refresh + " Hz" : "",
    },
  ];
}
