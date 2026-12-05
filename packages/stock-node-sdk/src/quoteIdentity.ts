// Keep internal routing identity separate from the provider's display code.
export function canonicalUsQuoteCode(code: string): string {
  return code.toUpperCase().replace(/^([A-Z]+)[.-]([A-Z])$/, '$1.$2');
}

// Only the adapter that knows the original upstream fields can distinguish
// a usable no-trade row from a generic missing price normalized to zero.
export const knownNoTradeQuotes = new WeakSet<object>();
