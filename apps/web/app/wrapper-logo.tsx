export function WrapperLogo({ year, open }: { year: number; open: () => void }) {
  return (
    <>
      <span className="brand-divider" aria-hidden="true" />
      <button
        type="button"
        className="wrapper-logo"
        onClick={open}
        aria-label={'wrapper · Tu año ' + year}
        aria-haspopup="dialog"
        title={'Tu año deportivo ' + year}
      >
        <svg viewBox="0 0 52 38" width="38" height="30" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="wrapper-rise" x1="0" x2="0.7" y1="1" y2="0">
              <stop stopColor="#ff4500" />
              <stop offset=".6" stopColor="#ff8035" />
              <stop offset="1" stopColor="#ffbb65" />
            </linearGradient>
          </defs>
          <path d="M1 7h10l4 15-6 10zM22 7h10l4 15-6 10z" fill="#ff5322" />
          <path d="M9 32 22 7h10L19 32zM30 32 45 2h7L40 32z" fill="url(#wrapper-rise)" />
          <path d="m22 7 3 12 3-6zM9 32l6-11 1 4z" fill="#b6290f" opacity=".58" />
        </svg>
        <span>wrapper</span>
      </button>
    </>
  )
}
