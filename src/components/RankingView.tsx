import { FormEvent, useCallback, useEffect, useState } from "react";
import { Check, UserPlus, Users, X, Zap } from "lucide-react";
import { api } from "../api";

type PublicUser = { id: number; name: string; username: string };
type FriendsData = { friends: PublicUser[]; incoming: PublicUser[]; outgoing: PublicUser[] };
type RankingEntry = PublicUser & { weeklyXp: number; workouts: number; position: number; isMe: boolean };
type RankingData = { weekStart: string; weekEnd: string; entries: RankingEntry[] };

const MEDAL_COLORS = ["#ffdb3c", "#d7ded2", "#e0995e"];
const AVATAR_COLORS = ["#00e676", "#7fd8ff", "#ffdb3c", "#ff6b9a", "#b388ff", "#ff9e40"];

function Initials({ user, size = 44 }: { user: PublicUser; size?: number }) {
  const initials = user.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full font-black text-[#101012]"
      style={{ width: size, height: size, background: AVATAR_COLORS[user.id % AVATAR_COLORS.length] }}
    >
      {initials || "?"}
    </span>
  );
}

function shortDate(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", day: "numeric", month: "short" });
}

// Domingo 23:59 no fuso do usuario: quantos dias faltam para a semana virar.
function daysLeft(weekEnd: string, today: string) {
  const diff = (Date.parse(`${weekEnd}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000;
  return Math.max(0, Math.round(diff));
}

export function RankingView({ today }: { today: string }) {
  const [ranking, setRanking] = useState<RankingData | null>(null);
  const [friends, setFriends] = useState<FriendsData | null>(null);
  const [handle, setHandle] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [nextRanking, nextFriends] = await Promise.all([
      api<RankingData>("/api/friends/ranking"),
      api<FriendsData>("/api/friends"),
    ]);
    setRanking(nextRanking);
    setFriends(nextFriends);
  }, []);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : "Erro ao carregar ranking."));
  }, [load]);

  const run = async (action: () => Promise<string | void>) => {
    try {
      setBusy(true);
      setError("");
      setMessage("");
      const result = await action();
      if (result) setMessage(result);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo deu errado.");
    } finally {
      setBusy(false);
    }
  };

  const add = (event: FormEvent) => {
    event.preventDefault();
    if (!handle.trim()) return;
    run(async () => {
      const result = await api<{ status: "pending" | "accepted" }>("/api/friends/requests", {
        method: "POST",
        body: JSON.stringify({ username: handle }),
      });
      setHandle("");
      return result.status === "accepted" ? "Agora voces sao amigos!" : "Pedido enviado!";
    });
  };

  const accept = (user: PublicUser) =>
    run(async () => {
      await api(`/api/friends/requests/${user.id}/accept`, { method: "POST" });
      return `Voce e ${user.name} agora sao amigos!`;
    });

  const remove = (user: PublicUser, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    run(async () => {
      await api(`/api/friends/${user.id}`, { method: "DELETE" });
    });
  };

  return (
    <>
      <div className="mb-6 flex items-end justify-between gap-3">
        <h2 className="text-3xl font-black uppercase leading-none">Ranking</h2>
        {ranking && (
          <p className="text-right text-xs font-bold text-[#bacbb9]">
            {shortDate(ranking.weekStart)} - {shortDate(ranking.weekEnd)}
            <br />
            {daysLeft(ranking.weekEnd, today) === 0
              ? "Ultimo dia da semana!"
              : `Termina em ${daysLeft(ranking.weekEnd, today)} dias`}
          </p>
        )}
      </div>

      <section className="mb-8 space-y-3">
        {!ranking && !error && <p className="text-center text-[#bacbb9]">Carregando...</p>}
        {ranking?.entries.map((entry) => (
          <article
            key={entry.id}
            className={`flex items-center gap-3 rounded-3xl border p-4 ${
              entry.isMe ? "border-[#00e676] bg-[#00e676]/10" : "border-[#353437] bg-[#1c1b1d]"
            }`}
          >
            {entry.position <= 3 && entry.weeklyXp > 0 ? (
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base font-black text-[#101012]"
                style={{ background: MEDAL_COLORS[entry.position - 1] }}
              >
                {entry.position}
              </span>
            ) : (
              <span className="flex w-8 shrink-0 justify-center text-lg font-black text-[#bacbb9]">{entry.position}</span>
            )}
            <Initials user={entry} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-black uppercase">
                {entry.name} {entry.isMe && <span className="text-xs text-[#00e676]">(voce)</span>}
              </p>
              <p className="truncate text-xs font-bold text-[#bacbb9]">
                {entry.username} - {entry.workouts} {entry.workouts === 1 ? "treino" : "treinos"}
              </p>
            </div>
            <p className="flex shrink-0 items-center gap-1 text-lg font-black text-[#ffdb3c]">
              <Zap size={16} fill="currentColor" />
              {entry.weeklyXp.toLocaleString("pt-BR")}
            </p>
          </article>
        ))}
        {ranking && ranking.entries.length === 1 && (
          <p className="rounded-3xl bg-[#1c1b1d] p-5 text-center text-sm text-[#bacbb9]">
            Adicione amigos pelo @usuario para disputar o ranking da semana.
          </p>
        )}
      </section>

      <section className="rounded-3xl border border-[#353437] bg-[#1c1b1d] p-5">
        <h3 className="mb-4 flex items-center gap-2 font-black uppercase tracking-widest text-[#d7ded2]">
          <Users size={18} /> Amigos
        </h3>
        <form onSubmit={add} className="flex gap-2">
          <input
            value={handle}
            onChange={(event) => setHandle(event.target.value)}
            placeholder="@usuario"
            maxLength={80}
            autoCapitalize="none"
            className="min-w-0 flex-1 rounded-2xl border border-[#3b4740] bg-[#101012] px-4 py-3 font-bold text-white outline-none focus:border-[#00e676]"
          />
          <button
            type="submit"
            disabled={busy || !handle.trim()}
            className="flex items-center gap-1 rounded-2xl bg-[#00e676] px-4 text-sm font-black uppercase text-[#003318] disabled:opacity-50"
          >
            <UserPlus size={18} /> Add
          </button>
        </form>
        {message && <p className="mt-3 text-sm text-[#75ff9e]">{message}</p>}
        {error && (
          <p className="mt-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-100">{error}</p>
        )}

        {friends && friends.incoming.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 text-xs font-black uppercase tracking-widest text-[#ffdb3c]">Pedidos recebidos</p>
            {friends.incoming.map((user) => (
              <div key={user.id} className="flex items-center gap-3 py-2">
                <Initials user={user} size={36} />
                <p className="min-w-0 flex-1 truncate font-bold">
                  {user.name} <span className="text-xs text-[#bacbb9]">{user.username}</span>
                </p>
                <button onClick={() => accept(user)} disabled={busy} aria-label="Aceitar" className="rounded-xl bg-[#00e676] p-2 text-[#003318]">
                  <Check size={18} />
                </button>
                <button onClick={() => remove(user)} disabled={busy} aria-label="Recusar" className="rounded-xl border border-[#3b4740] p-2 text-[#d7ded2]">
                  <X size={18} />
                </button>
              </div>
            ))}
          </div>
        )}

        {friends && friends.outgoing.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 text-xs font-black uppercase tracking-widest text-[#bacbb9]">Aguardando resposta</p>
            {friends.outgoing.map((user) => (
              <div key={user.id} className="flex items-center gap-3 py-2">
                <Initials user={user} size={36} />
                <p className="min-w-0 flex-1 truncate font-bold text-[#d7ded2]">{user.username}</p>
                <button onClick={() => remove(user)} disabled={busy} className="text-xs font-black uppercase text-[#bacbb9]">
                  Cancelar
                </button>
              </div>
            ))}
          </div>
        )}

        {friends && friends.friends.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 text-xs font-black uppercase tracking-widest text-[#bacbb9]">
              Seus amigos ({friends.friends.length})
            </p>
            {friends.friends.map((user) => (
              <div key={user.id} className="flex items-center gap-3 py-2">
                <Initials user={user} size={36} />
                <p className="min-w-0 flex-1 truncate font-bold">
                  {user.name} <span className="text-xs text-[#bacbb9]">{user.username}</span>
                </p>
                <button
                  onClick={() => remove(user, `Desfazer amizade com ${user.name}?`)}
                  disabled={busy}
                  className="text-xs font-black uppercase text-[#bacbb9] hover:text-red-400"
                >
                  Remover
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
