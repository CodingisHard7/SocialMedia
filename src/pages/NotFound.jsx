import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-5xl font-light text-muted-foreground">404</p>
      <h1 className="text-lg font-semibold">This page doesn&apos;t exist</h1>
      <Link to="/clients" className="text-sm text-primary hover:underline">Go to your clients</Link>
    </main>
  );
}
