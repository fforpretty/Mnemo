import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";

export function KnowledgePage() {
  return (
    <div className="split-layout split-layout--knowledge">
      <aside className="panel panel--rail" aria-label="Knowledge types">
        <PageHeader title="Types" description="Built-in and custom types." />
        <EmptyState
          title="No filters yet"
          description="Type filters will appear here when the knowledge base is connected."
        />
      </aside>
      <section className="panel" aria-label="Knowledge entries">
        <PageHeader title="Entries" description="Project-scoped knowledge records." />
        <EmptyState
          title="No entries"
          description="Characters, locations, and other entries will list here."
        />
      </section>
      <section className="panel panel--detail" aria-label="Entry detail">
        <PageHeader title="Detail" description="Selected entry content." />
        <EmptyState
          title="Nothing selected"
          description="Select an entry to inspect summary, fields, and links."
        />
      </section>
    </div>
  );
}
