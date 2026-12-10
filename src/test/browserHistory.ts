/**
 * Session history that behaves like a browser's, for tests of `createWebHistory` code: traversal
 * is asynchronous, its target is fixed when `back()` / `go()` is called, and a `pushState` in
 * the meantime truncates the forward entries. happy-dom's own history does not model this.
 */
interface Entry {
  state: unknown
  url: string
}

export interface BrowserHistory {
  restore: () => void
}

export function installBrowserHistory(): BrowserHistory {
  const target = window.history
  const replace = target.replaceState.bind(target)
  const original = {
    pushState: target.pushState,
    replaceState: target.replaceState,
    go: target.go,
    back: target.back,
    forward: target.forward,
  }
  const entries: Entry[] = [{ state: null, url: '/' }]
  let index = 0
  replace(null, '', '/')

  function resolveUrl(url: string | URL | null | undefined): string {
    if (url === null || url === undefined) return entries[index]?.url ?? '/'
    const next = new URL(String(url), window.location.href)
    return `${next.pathname}${next.search}${next.hash}`
  }

  function go(delta = 0): void {
    const destination = index + delta
    setTimeout(() => {
      const entry = entries[destination]
      if (!entry || destination === index) return
      index = destination
      replace(entry.state, '', entry.url)
      window.dispatchEvent(new PopStateEvent('popstate', { state: entry.state }))
    }, 0)
  }

  Object.assign(target, {
    pushState(state: unknown, _unused: string, url?: string | URL | null): void {
      const entry = { state: structuredClone(state), url: resolveUrl(url) }
      entries.splice(index + 1, entries.length, entry)
      index += 1
      replace(entry.state, '', entry.url)
    },
    replaceState(state: unknown, _unused: string, url?: string | URL | null): void {
      const entry = { state: structuredClone(state), url: resolveUrl(url) }
      entries[index] = entry
      replace(entry.state, '', entry.url)
    },
    go,
    back: (): void => go(-1),
    forward: (): void => go(1),
  })

  return {
    restore: () => {
      Object.assign(target, original)
      replace(null, '', '/')
    },
  }
}
