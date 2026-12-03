export function NotificationPreview({ title, message }: { title: string; message: string }) {
  return (
    <div className="rounded-lg border border-[#e4dfd7] bg-[#faf9f7] px-4 py-3">
      <p className="mb-1 text-[11px] font-semibold uppercase tracking-[.1em] text-[#b08d57]">
        Guest notification preview
      </p>
      <p className="m-0 text-sm font-semibold text-[#1e2d4a]">{title}</p>
      <p className="m-0 mt-0.5 text-xs leading-relaxed text-[#5a6578]">{message}</p>
    </div>
  );
}
