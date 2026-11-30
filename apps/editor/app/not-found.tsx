import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="error-page">
      <h1>Not found</h1>
      <p className="muted">This page doesn’t exist, or you don’t have access to it.</p>
      <Link className="btn btn--solid" href="/sites">Your sites</Link>
    </div>
  );
}
