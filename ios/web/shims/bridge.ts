/**
 * Jembatan ke sisi native (Swift). Di iPhone: WKScriptMessageHandlerWithReply "gbc".
 * Di test Node (ios/scripts/test-web.mjs): globalThis.__gbcBridge.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function bridge(msg: Record<string, unknown>): Promise<any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const g = globalThis as any;
  if (typeof g.__gbcBridge === "function") return g.__gbcBridge(msg);
  return g.webkit.messageHandlers.gbc.postMessage(msg);
}
