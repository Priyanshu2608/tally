import { App } from "@/components/App";
import { Locked } from "@/components/Locked";
import { Welcome } from "@/components/Welcome";
import { readSession } from "@/lib/auth";
import { monthOf, today } from "@/lib/calc";
import { loadMoney } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ add?: string; open?: string }> }) {
  const now = today();
  const month = monthOf(now);
  const s = await readSession();
  if (s && !s.open) return <Locked name={s.name} passkeys={s.passkeys} month={month} />;
  const money = s ? await loadMoney(s.userId) : null;
  if (!s || !money || s.setup !== "done") {
    return <Welcome setup={s && s.setup !== "done" ? s.setup : null} accounts={money?.accounts ?? []} txs={money?.txs ?? []} passkeys={s?.passkeys ?? 0} month={month} invite={Boolean(process.env.INVITE_CODE)} sample={process.env.TALLY_DEMO === "1" && !process.env.DATABASE_URL} />;
  }
  const { add, open } = await searchParams;
  const opening = add !== undefined ? "add" : typeof open === "string" ? open : null;
  return <App key={s.id} name={s.name} avatar={s.avatar} role={s.role} birthday={s.birthday} lockAfter={s.lockAfter} {...money} startDate={now} opening={opening} />;
}
