import React from "react";
import type { NearbyScan } from "@/lib/schema";
import type { AccessPoint, ApMapping } from "@/lib/types";
import { identifyAp } from "@/lib/ap-association";
import { cn, formatMacAddress } from "@/lib/utils";

/** "12 access points, 3 of this network" or why there are none */
export function nearbySummary(nearby: NearbyScan, ssid: string): string {
  if (nearby.error) return "scan failed";
  const n = nearby.aps.length;
  if (!n) return "none found";
  const own = ssid ? nearby.aps.filter((ap) => ap.ssid === ssid).length : 0;
  return `${n} access point${n === 1 ? "" : "s"}${own ? `, ${own} of this network` : ""}`;
}

/**
 * The access points a point's scan saw, strongest first: a list that opens
 * under the point's details. Estimated signals (from a percentage) are
 * marked with "≈".
 */
export function NearbyList({
  nearby,
  ssid,
  connectedBssid,
  accessPoints,
  apMapping,
}: {
  nearby: NearbyScan;
  ssid: string;
  connectedBssid: string;
  accessPoints: AccessPoint[];
  apMapping: ApMapping[];
}) {
  const estimated = nearby.rssiSource === "estimated";
  const connected = connectedBssid.replace(/[:-]/g, "").toLowerCase();
  return (
    <details className="border-t px-3 py-2 text-xs" data-testid="point-nearby">
      <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground">
        Access points nearby: {nearbySummary(nearby, ssid)}
      </summary>
      {nearby.error && (
        <p className="mt-1.5 text-destructive" data-testid="point-nearby-error">
          {nearby.error}
        </p>
      )}
      {nearby.aps.length > 0 && (
        <>
          <ul className="tabular mt-1.5 max-h-56 space-y-1 overflow-y-auto">
            {nearby.aps.map((ap) => {
              const id = identifyAp(ap.bssid, accessPoints, apMapping);
              const named = id && id.source !== "bssid" ? id.name : "";
              const mine = !!ssid && ap.ssid === ssid;
              return (
                <li
                  key={ap.bssid}
                  title={[
                    ap.security,
                    ap.phyMode,
                    ap.channelWidth ? `${ap.channelWidth} MHz` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  data-testid="point-nearby-ap"
                >
                  <div className="flex items-baseline gap-2">
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate",
                        mine ? "font-medium" : "text-muted-foreground",
                      )}
                    >
                      {ap.ssid || "hidden network"}
                      {named ? ` · ${named}` : ""}
                    </span>
                    <span className="shrink-0">
                      {estimated ? "≈" : ""}
                      {ap.rssi} dBm
                    </span>
                  </div>
                  <div className="flex gap-2 text-[11px] text-muted-foreground">
                    <span className="font-mono">
                      {formatMacAddress(ap.bssid)
                        .toLowerCase()
                        .replace(/-/g, ":")}
                    </span>
                    <span>
                      ch {ap.channel || "?"}
                      {ap.band ? ` · ${ap.band} GHz` : ""}
                    </span>
                    {ap.bssid === connected && (
                      <span className="ml-auto text-foreground">connected</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {estimated && (
            <p className="mt-1.5 text-muted-foreground">
              ≈ estimated: this system reports signal as a percentage.
            </p>
          )}
        </>
      )}
    </details>
  );
}
