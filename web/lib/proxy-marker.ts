export function markerSeen(
  health: { sawMarker?: boolean | null; recent?: Array<{ marker?: string | null; params?: unknown }> },
  marker: string,
): boolean {
  const needle = marker.trim().toLowerCase();
  if (health.sawMarker === true) return true;
  return (health.recent ?? []).some((entry) => {
    if (entry.marker?.toLowerCase() === needle) return true;
    try {
      return JSON.stringify(entry.params ?? []).toLowerCase().includes(needle);
    } catch {
      return false;
    }
  });
}

export function randomMarkerAddress(bytes: Uint8Array): string {
  if (bytes.length < 20) throw new Error("marker needs 20 random bytes");
  return `0x${Array.from(bytes.slice(0, 20), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}
