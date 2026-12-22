export function EnvelopeIllustration({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 260 180" role="img" aria-label="A delicate illustrated envelope" className={className}>
      <defs>
        <linearGradient id="envFront" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f7f4fc" />
          <stop offset="100%" stopColor="#e0d5f4" />
        </linearGradient>
        <linearGradient id="envFlap" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#efe9f9" />
          <stop offset="100%" stopColor="#c9b6ea" />
        </linearGradient>
      </defs>
      <ellipse cx="130" cy="160" rx="96" ry="10" fill="#e0d5f4" opacity="0.45" />
      <rect x="34" y="44" width="192" height="118" rx="16" fill="url(#envFront)" stroke="#c9b6ea" strokeWidth="1.5" />
      <path d="M34 60 L130 124 L226 60" fill="none" stroke="#b095dd" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M34 162 L104 108 M226 162 L156 108" stroke="#d8cbf1" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M130 16 C150 4 178 10 188 28 C172 30 148 30 130 16 Z" fill="#f5eee3" opacity="0.9" />
      <rect x="98" y="78" width="64" height="42" rx="7" fill="#fffefb" stroke="#c9b6ea" strokeWidth="1.2" />
      <path d="M110 92h40M110 101h32M110 110h24" stroke="#b095dd" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="130" cy="84" r="6" fill="url(#envFlap)" stroke="#9a7bd0" strokeWidth="1.2" />
      <path d="M58 30 l4 9 9 4 -9 4 -4 9 -4 -9 -9 -4 9 -4 z" fill="#e0d5f4" />
      <circle cx="214" cy="34" r="3" fill="#c9b6ea" />
      <circle cx="42" cy="18" r="2.2" fill="#d8cbf1" />
    </svg>
  );
}

/** Renders a letter in the reading experience — always plain text, never HTML. */
export function LetterContent({ content, className = "" }: { content: string; className?: string }) {
  const paragraphs = content.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return (
    <div className={`letter-body ${className}`}>
      {paragraphs.map((para, i) => (
        <p key={i} className={i === 0 ? "" : "mt-5"}>
          {para.split("\n").map((line, j, arr) => (
            <span key={j}>
              {line}
              {j < arr.length - 1 && <br />}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}
