// A saved API key may only be reused for the destination it was saved with.
// Pure module so it can be unit-tested with node --test.
type Destination = { provider?: string; connectionType?: string; apiEndpoint?: string; endpoint?: string };

const url = (a: Destination) =>
  (a.apiEndpoint || (a.connectionType === "API" ? a.endpoint : "") || "").replace(/\/+$/, "");

export function sameDestination(saved: Destination, next: Destination): boolean {
  return saved.provider === next.provider && url(saved) === url(next);
}
