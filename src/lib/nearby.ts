/**
 * nearby.ts - the access points a point's scan saw (point.nearby, 0.12+):
 * turning an OS scan into what is saved, and reading it back.
 *
 * Only what the OS reported is kept; nothing is made up. A value the OS
 * did not give stays 0 or "", and rssiSource says whether the dBm values
 * were reported ("measured") or converted from a percentage ("estimated").
 */
import type { NearbyAp, NearbyScan } from "./schema";
import { NEARBY_MAX } from "./schema";
import type { WifiResults, WifiScanResults } from "./types";
import { isValidMacAddress, normalizeMacAddress } from "./utils";

const int = (n: number, min: number, max: number) =>
  Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : 0;

/** One scan entry as saved, or null if it has no usable BSSID or signal */
export function toNearbyAp(wifi: WifiResults): NearbyAp | null {
  if (!isValidMacAddress(wifi.bssid ?? "")) return null;
  const rssi = Number(wifi.rssi);
  if (!Number.isFinite(rssi) || rssi >= 0 || rssi < -120) return null;
  const band = [2.4, 5, 6].includes(wifi.band) ? wifi.band : 0;
  return {
    bssid: normalizeMacAddress(wifi.bssid),
    ssid: (wifi.ssid ?? "").slice(0, 64),
    rssi: Math.round(rssi),
    channel: int(wifi.channel, 0, 255),
    band,
    channelWidth: int(wifi.channelWidth, 0, 320),
    phyMode: (wifi.phyMode ?? "").slice(0, 16),
    security: (wifi.security ?? "").slice(0, 40),
  };
}

/**
 * What to save for a point from a scan: one entry per BSSID (the
 * strongest reading if the OS listed one twice), strongest first, at most
 * NEARBY_MAX. A failed scan is saved as its error, with no access points.
 */
export function toNearbyScan(scan: WifiScanResults, at: number): NearbyScan {
  const rssiSource = scan.rssiEstimated ? "estimated" : "measured";
  if (scan.reason) {
    return { at, rssiSource, aps: [], error: scan.reason.slice(0, 500) };
  }
  const best = new Map<string, NearbyAp>();
  for (const wifi of scan.SSIDs) {
    const ap = toNearbyAp(wifi);
    if (!ap) continue;
    const seen = best.get(ap.bssid);
    if (!seen || ap.rssi > seen.rssi) best.set(ap.bssid, ap);
  }
  const aps = [...best.values()]
    .sort((a, b) => b.rssi - a.rssi || a.bssid.localeCompare(b.bssid))
    .slice(0, NEARBY_MAX);
  return { at, rssiSource, aps };
}

/** A scan that could not run at all (it threw) */
export function failedNearbyScan(err: unknown, at: number): NearbyScan {
  const message = err instanceof Error ? err.message : String(err);
  return {
    at,
    rssiSource: "measured",
    aps: [],
    error: `The scan failed: ${message}`.slice(0, 500),
  };
}

/**
 * The strongest access point of the point's network other than the one it
 * was connected to: the best place to roam to. null if the scan has none
 * (or the point has no scan).
 */
export function strongestOther(
  nearby: NearbyScan | undefined,
  ssid: string,
  connectedBssid: string,
): NearbyAp | null {
  if (!nearby || !ssid) return null;
  const connected = isValidMacAddress(connectedBssid)
    ? normalizeMacAddress(connectedBssid)
    : "";
  return (
    nearby.aps.find((ap) => ap.ssid === ssid && ap.bssid !== connected) ?? null
  );
}
