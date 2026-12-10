import { Component, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

export class RouteErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean; isChunkError: boolean }
> {
  state = { failed: false, isChunkError: false };

  static getDerivedStateFromError(error: Error) {
    const msg = error?.message || '';
    const isChunkError =
      error?.name === 'ChunkLoadError' ||
      /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk/i.test(msg);
    return { failed: true, isChunkError };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('RouteErrorBoundary caught error:', error, info);
    const msg = error?.message || '';
    const isChunkError =
      error?.name === 'ChunkLoadError' ||
      /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk/i.test(msg);
    if (isChunkError && typeof window !== 'undefined') {
      const key = 'crmos_chunk_reload_at';
      const lastReload = Number(sessionStorage.getItem(key) || '0');
      if (Date.now() - lastReload > 15000) {
        sessionStorage.setItem(key, String(Date.now()));
        window.location.reload();
      }
    }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section role="alert" className="mx-auto max-w-lg space-y-4 py-12 px-4">
        <h1 className="text-xl font-semibold">Dit scherm kon niet worden geopend</h1>
        <p className="text-sm text-muted-foreground">
          {this.state.isChunkError
            ? 'Er staat een nieuwe versie van CRMos klaar. Vernieuw de pagina om door te gaan.'
            : 'Probeer het opnieuw of open een ander onderdeel via de navigatie.'}
        </p>
        <div className="flex items-center gap-4">
          <button
            type="button"
            className="underline text-sm font-medium"
            onClick={() => {
              if (this.state.isChunkError) {
                window.location.reload();
              } else {
                this.setState({ failed: false, isChunkError: false });
              }
            }}
          >
            {this.state.isChunkError ? 'Pagina vernieuwen' : 'Opnieuw proberen'}
          </button>
          <Link className="underline text-sm font-medium" to="/dashboard">
            Naar het dashboard
          </Link>
        </div>
      </section>
    );
  }
}
