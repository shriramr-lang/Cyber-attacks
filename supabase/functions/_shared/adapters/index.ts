import type { Adapter } from "../types.ts";
import { cisaKevAdapter } from "./cisa_kev.ts";
import { nvdAdapter } from "./nvd.ts";
import { ransomwareLiveAdapter } from "./ransomware_live.ts";
import { rssAdapter } from "./rss.ts";
import { sec8kAdapter } from "./sec_8k.ts";

export const ADAPTERS: Record<string, Adapter | undefined> = {
  rss: rssAdapter,
  cisa_kev: cisaKevAdapter,
  nvd: nvdAdapter,
  sec_8k: sec8kAdapter,
  ransomware_live: ransomwareLiveAdapter,
};
