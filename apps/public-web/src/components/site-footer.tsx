export function SiteFooter() {
  return (
    <footer className="mt-8 border-t border-line bg-white">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-1 px-4 py-5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="font-medium text-ink">
          Independent Collation · <span className="font-normal text-muted">Public Election Results Portal</span>
        </p>
        <p>Officially published election results and polling-unit result sheets.</p>
      </div>
    </footer>
  );
}
