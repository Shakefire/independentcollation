export function FilterBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-4 grid gap-3 rounded border border-line bg-[#fafafa] p-3 sm:grid-cols-2 xl:grid-cols-4">
      {children}
    </div>
  );
}
