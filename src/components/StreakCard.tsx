import { useState } from "react";
import { Flame, Snowflake, Zap } from "lucide-react";
import { addDays, todayInTimezone } from "../achievements";
import { api } from "../api";
import type { DashboardData } from "../types";
import { ShareButton } from "./ShareButton";

export function StreakCard({
  data,
  applyData,
}: {
  data: DashboardData;
  applyData: (data: DashboardData) => void;
}) {
  const { user, shop } = data;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const full = user.streakFreezes >= shop.maxFreezes;
  const affordable = user.xpBalance >= shop.freezeCost;
  const yesterday = addDays(todayInTimezone(user.timezone), -1);
  const savedYesterday = data.frozenDates.includes(yesterday);

  const buy = async () => {
    if (!window.confirm(`Comprar 1 protecao de sequencia por ${shop.freezeCost} XP? Seu level nao diminui.`)) return;
    try {
      setBusy(true);
      setError("");
      applyData(await api<DashboardData>("/api/me/streak-freeze", { method: "POST" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao comprar protecao.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mb-10 rounded-3xl border border-[#353437] bg-[#1c1b1d] p-5">
      <div className="flex items-center gap-4">
        <div className="rounded-2xl bg-[#00e676]/10 p-4 text-[#00e676]">
          <Flame size={34} fill="currentColor" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xl font-black">
            <span className="text-[#00e676]">{user.streak}</span> {user.streak === 1 ? "DIA SEGUIDO" : "DIAS SEGUIDOS"}
          </p>
          {savedYesterday ? (
            <p className="text-base font-bold text-[#7fd8ff]">Uma protecao salvou sua sequencia ontem!</p>
          ) : (
            <p className="text-lg font-bold text-[#d7ded2]">Mantenha o ritmo!</p>
          )}
        </div>
      </div>

      <div className="mt-4 flex justify-end">
        <ShareButton data={data} />
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#2a2b2f] pt-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-[#7fd8ff]">
            <Snowflake size={16} />
            {user.streakFreezes}/{shop.maxFreezes} protecoes
          </p>
          <p className="mt-1 text-xs text-[#bacbb9]">
            Salvam sua sequencia se voce perder um dia.
          </p>
        </div>
        <button
          onClick={buy}
          disabled={busy || full || !affordable}
          title={full ? "Limite de protecoes atingido" : !affordable ? "XP insuficiente" : undefined}
          className="flex shrink-0 items-center gap-1 rounded-2xl border border-[#7fd8ff]/40 px-3 py-2 text-xs font-black uppercase tracking-widest text-[#7fd8ff] disabled:opacity-40"
        >
          {full ? (
            "Cheio"
          ) : (
            <>
              <Zap size={14} fill="currentColor" className="text-[#ffdb3c]" /> {shop.freezeCost}
            </>
          )}
        </button>
      </div>
      <p className="mt-2 text-right text-[11px] font-bold text-[#6f7570]">
        Saldo: {user.xpBalance.toLocaleString("pt-BR")} XP
      </p>
      {error && (
        <p className="mt-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-100">{error}</p>
      )}
    </section>
  );
}
