import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container-page pt-20">
      <p className="label text-muted-strong">404</p>
      <h1 className="mt-3 text-headline font-medium uppercase">Not found</h1>
      <p className="mt-4 max-w-xl text-lg text-muted-strong">
        This page or record does not exist. It may have been merged into another record or removed after review.
      </p>
      <div className="mt-8 flex gap-3">
        <Link href="/database" className="btn">Search the database</Link>
        <Link href="/" className="btn btn-quiet">Home</Link>
      </div>
    </div>
  );
}
