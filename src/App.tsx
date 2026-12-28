import { useEffect, useState, type KeyboardEvent } from "react";

const CODES = "USD KES EUR GBP JPY CAD AUD CHF CNY INR ZAR NGN UGX TZS AED SAR BRL SGD HKD NZD MXN EGP GHS RWF ETB KRW TRY NOK SEK PLN".split(" ");
const NAMES = new Intl.DisplayNames(["en"], { type: "currency" });
const SOURCES = [
  (c: string) => `https://open.er-api.com/v6/latest/${c.toUpperCase()}`,
];

// Browser storage can be blocked, so every access is guarded.
const load = <T,>(key: string, fallback: T): T => {
  try {
    const stored = localStorage.getItem(key);
    return stored ? JSON.parse(stored) as T : fallback;
  } catch {
    return fallback;
  }
};
const save = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};

const format = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });

// Loads rates for a base currency, falling back to the last saved copy.
type RateState = {
  base?: string;
  rates?: Record<string, number>;
  date?: string;
  loading?: boolean;
  failed?: boolean;
};

function useRates(base: string) {
  const [state, setState] = useState<RateState>({});
  const [attempt, setAttempt] = useState(0);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const key = base.toLowerCase();
    const saved = load<RateState | null>(`rates:${key}`, null);
    setState({ base, ...(saved ?? {}), loading: true });

    (async () => {
      for (const url of SOURCES) {
        try {
          const res = await fetch(url(key), { cache: "no-store" });
          if (!res.ok) continue;
          const json = await res.json();
          if (json.result === "error") continue;
          const sourceRates = json.rates ?? json[key];
          if (!sourceRates) continue;
          const rates = Object.fromEntries(
            Object.entries(sourceRates).map(([code, value]) => [code.toLowerCase(), value]),
          ) as Record<string, number>;
          const fresh = { rates, date: json.time_last_update_utc ?? json.date };
          save(`rates:${key}`, fresh);
          if (!cancelled) {
            setState({ base, ...fresh });
            setRevision((n) => n + 1);
          }
          return;
        } catch {}
      }
      if (!cancelled) setState({ base, ...(saved ?? {}), failed: true });
    })();

    return () => {
      cancelled = true;
    };
  }, [base, attempt]);

  const current = state.base === base ? state : { loading: true };
  return { ...current, revision, refresh: () => setAttempt((n) => n + 1) };
}

const CSS = `
@import url("https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;700&display=swap");
@keyframes ticker { to { transform: translateX(-50%); } }
@keyframes result-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
.ticker { display: flex; width: max-content; animation: ticker 55s linear infinite; }
.ticker:hover { animation-play-state: paused; }
.result-number { animation: result-in .35s ease-out both; }
.currency-scroll::-webkit-scrollbar { width: 8px; }
.currency-scroll::-webkit-scrollbar-thumb { background: #d4d4d4; border-radius: 99px; }
@media (prefers-reduced-motion: reduce) { .ticker, .result-number { animation: none; } }
`;

// Each character is its own tile, and it flips when it changes.
function Flaps({ text }: { text: string }) {
  const [whole, fraction] = text.split(".");
  return (
    <span aria-label={text} role="text" className="result-number block break-all text-[clamp(3.2rem,8vw,6.5rem)] leading-[0.86] tracking-[-0.055em] text-white">
      <span>{whole}</span>{fraction !== undefined && <span className="text-white/45">.{fraction}</span>}
    </span>
  );
}

// Searchable currency picker: type a code or a name, then click or press Enter.
function Gate({ label, value, onChange }: { label: string; value: string; onChange: (code: string) => void }) {
  const [query, setQuery] = useState<string | null>(null); // null means the list is closed
  const [active, setActive] = useState(0);
  const term = (query ?? "").trim().toLowerCase();
  const matches = CODES.filter((c) => `${c} ${NAMES.of(c)}`.toLowerCase().includes(term));

  const pick = (code: string) => {
    onChange(code);
    setQuery(null);
  };
  const open = () => {
    setQuery("");
    setActive(0);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") return setQuery(null);
    if (query === null) {
      if (e.key === "ArrowDown" || e.key === "Enter") open();
      return;
    }
    if (e.key === "Enter" && matches[active]) pick(matches[active]);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = Math.max(0, Math.min(active + step, matches.length - 1));
      setActive(next);
      document.getElementById(`${label}-${matches[next]}`)?.scrollIntoView({ block: "nearest" });
    }
  };

  return (
    <div className="relative">
      <label htmlFor={label} className="mb-2 block text-xs font-bold uppercase tracking-[0.18em] text-[#777]">{label}</label>
      <div className="flex h-[72px] items-center gap-3 rounded-2xl border border-[#dedede] bg-white px-4 transition focus-within:border-[#ed9d00] focus-within:ring-4 focus-within:ring-[#ffb000]/10">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#111] text-xs font-bold text-[#FFB000]">{value.slice(0, 2)}</span>
        <input
          id={label}
          role="combobox"
          aria-expanded={query !== null}
          aria-controls={`${label}-list`}
          aria-activedescendant={query !== null && matches[active] ? `${label}-${matches[active]}` : undefined}
          autoComplete="off"
          value={query ?? value}
          title={`${value} · ${NAMES.of(value)}`}
          placeholder="Search currency"
          onFocus={open}
          onClick={() => query === null && open()}
          onBlur={() => setQuery(null)}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 bg-transparent text-lg font-bold text-[#111] outline-none"
        />
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M4 6L8 10L12 6" stroke="#777" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </div>
      {query !== null && (
        <ul id={`${label}-list`} role="listbox" className="currency-scroll relative mt-2 max-h-64 w-full overflow-y-auto rounded-2xl border border-[#dedede] bg-white p-1.5 shadow-[0_20px_60px_rgba(0,0,0,.16)]">
          {matches.map((c, i) => (
            <li
              key={c}
              id={`${label}-${c}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(c)}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer break-words rounded-xl px-3 py-2.5 text-base ${i === active ? "bg-[#ffb000] text-black" : "text-[#111] hover:bg-[#f4f4f4]"}`}
            >
              <b className="mr-2">{c}</b> <span className="text-[#777]">{NAMES.of(c)}</span>
            </li>
          ))}
          {matches.length === 0 && <li className="px-3 py-3 text-base text-[#777]">No currency found</li>}
        </ul>
      )}
    </div>
  );
}
export default function App() {
  const [pair, setPair] = useState<[string, string]>(() => load<[string, string]>("pair", ["USD", "KES"]));
  const [amount, setAmount] = useState("1");
  const [from, to] = pair;
  const { rates, date, loading, failed, revision, refresh } = useRates(from);
  const rate = rates?.[to.toLowerCase()];
  const n = parseFloat(amount);
  const result = rate && !Number.isNaN(n) ? format(n * rate) : loading ? "..." : "---";
  useEffect(() => save("pair", pair), [pair]);
  const ticks = rate
    ? CODES.filter((c) => c !== to && rates[c.toLowerCase()]).map((c) => [c, format(rate / rates[c.toLowerCase()])])
    : [];
  return (
    <div className="min-h-screen bg-[#f3f3ef] text-[#111]" style={{ fontFamily: "'Barlow Condensed', 'Arial Narrow', sans-serif" }}>
      <style>{CSS}</style>
      <header className="border-b border-[#dfdfda] bg-[#f8f8f5]">
        <div className="mx-auto flex h-20 max-w-6xl items-center justify-between px-5 sm:px-8">
          <a href="/" className="flex items-center gap-3 text-[#111] no-underline" aria-label="Karencee home">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#ffb000] text-lg font-bold">K</span>
            <span className="text-2xl font-bold tracking-tight">Karencee</span>
          </a>
          <button onClick={refresh} disabled={loading} className={`flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-bold transition duration-200 disabled:cursor-wait ${loading ? "border-[#ffb000] bg-[#ffb000] text-[#111] shadow-[0_0_0_4px_rgba(255,176,0,.18)]" : "border-[#d6d6d0] bg-white text-[#555] hover:border-[#ffb000]"}`} aria-label={loading ? "Updating exchange rates" : "Refresh exchange rates"} aria-busy={loading}>
            <svg className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M13.8 5.5A5.9 5.9 0 1 0 14 9.2M13.8 5.5V1.8M13.8 5.5H10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
            <span className="whitespace-nowrap">{loading ? "Refreshing rates…" : "Refresh rates"}</span>
          </button>
        </div>
      </header>
      <div className="h-10 overflow-hidden border-b border-[#242424] bg-[#111] text-[#ffb000]">
        <div className="ticker">
          {[0, 1].map((copy) => (
            <ul key={copy} aria-hidden={copy === 1} className="flex">
              {(ticks.length ? ticks : [[from, "1"]]).map(([c, value]) => (
                <li key={c} className="whitespace-nowrap px-6 text-sm font-bold leading-10">
                  <span className="text-white/55">{c}</span> <span className="ml-2">{value} {to}</span>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
        <div className="mb-7">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.22em] text-[#9a7100]">Exchange rates</p>
          <h1 className="text-4xl font-bold tracking-tight text-[#111] sm:text-5xl">Convert your currency</h1>
        </div>
        <section className="grid overflow-hidden rounded-[28px] border border-[#deded8] bg-white shadow-[0_24px_70px_rgba(31,31,25,.07)] lg:grid-cols-[minmax(0,1.08fr)_minmax(340px,.92fr)]">
          <div className="min-w-0 p-5 sm:p-8 lg:p-10">
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_44px_minmax(0,1fr)] sm:gap-4">
              <Gate label="From" value={from} onChange={(c) => setPair([c, to])} />
              <button onClick={() => setPair([to, from])} aria-label="Swap currencies" className="flex h-11 w-11 items-center justify-center justify-self-center rounded-full border border-[#ddd] bg-[#f7f7f3] text-[#111] transition hover:rotate-180 hover:border-[#ffb000] hover:bg-[#ffb000] sm:mb-[14px]">
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M3 6H14M14 6L11 3M14 6L11 9M15 12H4M4 12L7 9M4 12L7 15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
              <Gate label="To" value={to} onChange={(c) => setPair([from, c])} />
            </div>
            <label className="mt-7 block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-[0.18em] text-[#777]">Amount</span>
              <div className="flex h-[88px] items-center rounded-2xl border border-[#dedede] bg-[#fafafa] px-5 transition focus-within:border-[#ed9d00] focus-within:ring-4 focus-within:ring-[#ffb000]/10">
                <span className="mr-3 text-xl font-bold text-[#aaa]">{from}</span>
                <input
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => {
                    const next = e.target.value.replace(/,/g, "");
                    if (/^\d*\.?\d*$/.test(next)) setAmount(next);
                  }}
                  placeholder="0"
                  className="min-w-0 flex-1 bg-transparent text-4xl font-bold text-[#111] outline-none sm:text-5xl"
                />
              </div>
            </label>
            <p role="status" className="mt-5 min-h-10 text-sm leading-5 text-[#777]">
              {loading && "Fetching the latest available rates. "}
              {failed && (rates ? "Couldn’t update, showing saved rates. " : "Couldn’t load rates. Check your connection. ")}
              {date && `Updated ${date}. `}
              Rates update daily. Bank and transfer rates may differ.
            </p>
          </div>
          <div className="relative flex min-h-[390px] min-w-0 flex-col justify-between overflow-hidden bg-[#171717] p-6 text-[#ffb000] sm:p-8 lg:p-10" aria-live="polite">
            <div className="absolute -right-20 -top-24 h-64 w-64 rounded-full border border-white/[0.06]" />
            <div className="absolute -right-10 -top-14 h-44 w-44 rounded-full border border-white/[0.06]" />
            <div className="relative">
              <p className="text-xs font-bold uppercase tracking-[0.22em] text-white/45">You receive</p>
              <p className="mt-7 text-sm font-bold text-[#ffb000]">{to} · {NAMES.of(to)}</p>
            </div>
            <div className="relative mt-10">
              <Flaps key={revision} text={result} />
            </div>
            <div className="relative mt-8 flex items-end justify-between border-t border-white/10 pt-5">
              <div>
                <p className="text-xs uppercase tracking-[0.16em] text-white/35">Exchange rate</p>
                <p className="mt-1 text-lg font-bold text-white">1 {from} = {rate ? format(rate) : "---"} {to}</p>
              </div>
              <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer" className="mb-1 text-xs font-bold text-white/45 underline decoration-white/20 underline-offset-4 hover:text-[#ffb000]" aria-label="Rates by ExchangeRate-API">Rates by ExchangeRate-API</a>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}