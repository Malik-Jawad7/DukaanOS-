export default function ScreenState({ title, body }) {
  return (
    <div className="min-h-screen grid place-items-center bg-[#F8FAFC] px-4">
      <div className="max-w-md text-center">
        <div className="mx-auto h-9 w-9 rounded-full border-2 border-slate-200 border-t-emerald-600 animate-spin" />
        <p className="mt-4 font-display text-lg font-semibold text-slate-950">{title}</p>
        {body ? <p className="mt-1 text-sm text-slate-500">{body}</p> : null}
      </div>
    </div>
  );
}
