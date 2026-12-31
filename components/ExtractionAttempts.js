// Name and colour of each service that can read a card (full class names so that Tailwind detects them).
const SERVICES = {
  gemini: { label: "Gemini", className: "bg-blue-50 text-blue-700 ring-blue-200" },
  groq: { label: "Groq", className: "bg-orange-50 text-orange-700 ring-orange-200" },
  openrouter: { label: "OpenRouter", className: "bg-violet-50 text-violet-700 ring-violet-200" },
  local: { label: "Browser (no AI)", className: "bg-amber-50 text-amber-800 ring-amber-200" },
};

// "failed": the model was called and did not answer; "skipped": the service was not called at all (no key…).
const STATUSES = {
  success: { symbol: "✓", label: "Success", className: "text-emerald-600" },
  failed: { symbol: "✗", label: "Failed", className: "text-red-600" },
  skipped: { symbol: "–", label: "Skipped", className: "text-gray-400" },
};

export function ServiceBadge({ source }) {
  const service = SERVICES[source];
  if (!service) return null;
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${service.className}`}>
      {service.label}
    </span>
  );
}

// Everything that was tried to read a card, in order.
// `attempts`: [{ source, model, status, reason, seconds }] (model and seconds are missing when "skipped").
export default function ExtractionAttempts({ attempts }) {
  const failedCount = attempts.filter(({ status }) => status === "failed").length;
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-600">
      <p className="font-medium text-gray-700">
        Models tried{failedCount > 0 && ` (${failedCount} failed)`}
      </p>
      <ol className="mt-1.5 max-h-80 space-y-2 overflow-y-auto p-0.5">
        {attempts.map(({ source, model, status, reason, seconds }, index) => (
          <li key={index} className="flex items-start gap-2">
            <span
              role="img"
              aria-label={STATUSES[status].label}
              className={`w-3 shrink-0 text-center text-sm font-bold leading-5 ${STATUSES[status].className}`}
            >
              {STATUSES[status].symbol}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <ServiceBadge source={source} />
                {model && <span className="break-all">{model}</span>}
              </p>
              {reason && <p className={`mt-0.5 ${STATUSES[status].className}`}>{reason}</p>}
            </div>
            {seconds && <span className="shrink-0 leading-5 tabular-nums">{seconds} s</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
