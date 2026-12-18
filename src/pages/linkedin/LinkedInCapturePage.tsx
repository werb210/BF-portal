// Old bookmarks include untrusted profile data in the fragment. Never submit it.
// The legacy capture API may register a job move without qualifying evidence.
export default function LinkedInCapturePage() {
  return <main className="mx-auto max-w-xl space-y-4 p-6">
    <h1>LinkedIn capture disabled</h1>
    <p>Nothing was imported. Review permitted prospects individually in BI or import your own authorized Connections.csv.</p>
    <a className="underline" href="/silo/bi/marketing?tab=acquisition">Open PGI acquisition</a>
  </main>;
}
