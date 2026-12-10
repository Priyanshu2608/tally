"use client";

/** A number whose digits roll to their new value, like a counter. Digits are keyed from the right so units stay units. */
export function Rolling({ text }: { text: string }) {
  const chars = [...text];
  return (
    <span className="rolling">
      <span className="sr">{text}</span>
      <span aria-hidden="true">
        {chars.map((c, i) => {
          const key = chars.length - i;
          if (!/\d/.test(c)) return <span key={`${key}${c}`} className="mark">{c}</span>;
          return <span key={key} className="digit"><span style={{ transform: `translateY(${-Number(c) * 10}%)` }}>{"0123456789".split("").map((n) => <i key={n}>{n}</i>)}</span></span>;
        })}
      </span>
    </span>
  );
}
