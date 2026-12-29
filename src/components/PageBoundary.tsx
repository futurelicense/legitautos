import { Component, type ReactNode } from 'react'

const RELOAD_KEY = 'legit-autoos-reloaded-at'

/** Messages browsers use when a lazily loaded page file is missing, usually because a newer version was deployed. */
function isStaleBundle(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Failed to fetch|ChunkLoadError|text\/html/i.test(
    message,
  )
}

type Props = { children: ReactNode }
type State = { error: unknown }

/**
 * Keeps a page that fails to load from blanking the whole workspace. A missing page file after a new
 * deployment reloads the app once to pick up the new version; anything else shows a message with a retry.
 */
export class PageBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error }
  }

  componentDidCatch(error: unknown) {
    if (!isStaleBundle(error)) return
    let last = 0
    try {
      last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0)
    } catch {
      /* sessionStorage blocked: fall through to the message */
    }
    if (Date.now() - last < 30_000) return // already reloaded just now: show the message instead of looping
    try {
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
    } catch {
      return
    }
    window.location.reload()
  }

  render() {
    if (!this.state.error) return this.props.children
    const stale = isStaleBundle(this.state.error)
    return (
      <section className="card denied" role="alert">
        <h1>{stale ? 'A newer version of the workspace is available' : 'This page could not be shown'}</h1>
        <p>
          {stale
            ? 'Reload to continue. Your records are kept in this browser and are not affected.'
            : 'Your records are safe in this browser. Reload the page, or go back to the overview.'}
        </p>
        <div className="actions">
          <button className="btn primary" type="button" onClick={() => window.location.reload()}>
            Reload
          </button>
          <a className="btn ghost" href="/app/overview">
            Back to overview
          </a>
        </div>
      </section>
    )
  }
}
