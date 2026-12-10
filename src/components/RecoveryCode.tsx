"use client";

import { Check, Copy } from "@phosphor-icons/react";
import { useState } from "react";
import { copyText } from "@/lib/browser";

export function RecoveryCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await copyText(code);
    setCopied(true);
  };
  return (
    <div className="recovery">
      <p>{code.split("-").map((g, i) => <span key={i}>{g}</span>)}</p>
      <button type="button" onClick={copy}>{copied ? <Check size={18} weight="bold" /> : <Copy size={18} weight="bold" />}{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}
