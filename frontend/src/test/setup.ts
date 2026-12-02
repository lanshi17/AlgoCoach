// Node 26 exposes an unconfigured global `localStorage` getter that shadows
// jsdom's storage in Vitest, so tests see `undefined`. Install a small in-memory
// Storage implementation when the environment did not provide one.
class MemoryStorage implements Storage {
  #values = new Map<string, string>()
  get length() { return this.#values.size }
  clear() { this.#values.clear() }
  getItem(key: string) { return this.#values.get(key) ?? null }
  key(index: number) { return Array.from(this.#values.keys())[index] ?? null }
  removeItem(key: string) { this.#values.delete(key) }
  setItem(key: string, value: string) { this.#values.set(key, String(value)) }
}
for (const name of ['localStorage', 'sessionStorage'] as const) {
  // jsdom already owns a working Storage instance; prefer it so tests that spy
  // on Storage.prototype keep intercepting writes.
  const storage = (window as unknown as Record<string, Storage | undefined>)[`_${name}`] ?? new MemoryStorage()
  if (!window[name]) Object.defineProperty(window, name, { configurable: true, value: storage })
}

Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }),
})
