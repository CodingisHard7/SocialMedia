import React from 'react';

export default class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('The app failed to render:', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const message = this.state.error instanceof Error ? this.state.error.message : String(this.state.error);
    return (
      <main className="min-h-screen bg-background p-6">
        <section className="mx-auto mt-[10vh] max-w-lg rounded-xl border bg-card p-6 shadow-sm">
          <h1 className="text-xl font-semibold">Something went wrong</h1>
          <p className="mt-2 text-sm text-muted-foreground">Your account and data are safe. Try reloading the page.</p>
          <pre className="mt-4 whitespace-pre-wrap rounded-lg bg-muted p-3 text-xs">{message}</pre>
          <button type="button" className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground" onClick={() => window.location.reload()}>Reload</button>
        </section>
      </main>
    );
  }
}
