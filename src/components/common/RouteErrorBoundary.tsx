import { Component, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

export class RouteErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section role="alert" className="mx-auto max-w-lg space-y-4 py-12">
        <h1 className="text-xl font-semibold">Dit scherm kon niet worden geopend</h1>
        <p>Probeer het opnieuw of open een ander onderdeel via de navigatie.</p>
        <button className="underline" onClick={() => this.setState({ failed: false })}>Opnieuw proberen</button>
        <Link className="ml-4 underline" to="/dashboard">Naar het dashboard</Link>
      </section>
    );
  }
}
