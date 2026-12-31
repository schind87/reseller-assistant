import type {
  NewFeatureItem,
  NewFeatureSet,
} from "@/content/new-features";

function formatSetDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function HelperMark() {
  return (
    <span className="shrink-0 rounded-lg bg-[var(--accent-soft)] px-2 py-1 text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
      Chrome helper
    </span>
  );
}

function FeatureItem({ item }: { item: NewFeatureItem }) {
  return (
    <li>
      <article className="flex flex-col gap-2 rounded-2xl border border-[var(--border)] bg-white p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="min-w-0 break-words text-lg font-semibold text-[var(--foreground)]">
            {item.title}
          </h3>
          {item.helper ? <HelperMark /> : null}
        </div>
        <p className="text-base text-[var(--foreground)]">{item.body}</p>
      </article>
    </li>
  );
}

export function NewFeaturesView({ sets }: { sets: NewFeatureSet[] }) {
  const sorted = sets.toSorted((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      {sorted.map((set) => {
        const dateId = `new-features-${set.date}`;
        return (
          <section
            key={set.id}
            aria-labelledby={dateId}
            className="flex flex-col gap-6"
          >
            <p
              id={dateId}
              className="text-sm font-semibold text-[var(--muted)]"
            >
              {formatSetDate(set.date)}
            </p>
            {set.groups.map((group) => {
              const headingId = `${dateId}-${group.heading
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")}`;
              return (
                <div key={group.heading} className="flex flex-col gap-3">
                  <h2
                    id={headingId}
                    className="font-[family-name:var(--font-brand)] text-2xl text-[var(--foreground)]"
                  >
                    {group.heading}
                  </h2>
                  <ul className="flex flex-col gap-3" aria-labelledby={headingId}>
                    {group.items.map((item) => (
                      <FeatureItem key={item.title} item={item} />
                    ))}
                  </ul>
                </div>
              );
            })}
          </section>
        );
      })}
    </>
  );
}
