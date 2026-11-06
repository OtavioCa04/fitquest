import { useEffect, useState } from "react";
import { Bell, BellOff, Download } from "lucide-react";
import { api } from "../api";
import {
  canInstall,
  currentPushSubscription,
  disablePush,
  enablePush,
  getPushConfig,
  isStandalone,
  onInstallAvailabilityChange,
  promptInstall,
  PushConfig,
  pushSupported,
} from "../pwa";

export function ReminderSettings() {
  const [config, setConfig] = useState<PushConfig | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [installable, setInstallable] = useState(canInstall());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => onInstallAvailabilityChange(() => setInstallable(canInstall())), []);

  useEffect(() => {
    let active = true;
    getPushConfig()
      .then(async (next) => {
        const subscription = await currentPushSubscription();
        if (!active) return;
        setConfig(next);
        setEnabled(!!subscription && Notification.permission === "granted");
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, []);

  const run = async (action: () => Promise<void>) => {
    try {
      setBusy(true);
      setError("");
      setMessage("");
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo deu errado.");
    } finally {
      setBusy(false);
    }
  };

  const toggle = () =>
    run(async () => {
      if (enabled) {
        await disablePush();
        setEnabled(false);
        setMessage("Lembretes desativados neste aparelho.");
      } else if (config?.publicKey) {
        await enablePush(config.publicKey);
        setEnabled(true);
        setMessage(`Pronto! Se voce ainda nao tiver treinado ate as ${config.reminderHour}h, avisamos.`);
      }
    });

  const sendTest = () =>
    run(async () => {
      await api("/api/push/test", { method: "POST" });
      setMessage("Notificacao de teste enviada.");
    });

  const pushAvailable = pushSupported() && !!config?.publicKey;
  const showInstall = installable && !isStandalone();
  if (!pushAvailable && !showInstall) return null;

  return (
    <section className="mt-8 rounded-3xl border border-[#353437] bg-[#1c1b1d] p-5">
      <h3 className="mb-2 font-black uppercase tracking-widest text-[#d7ded2]">
        Lembretes
      </h3>
      {pushAvailable && (
        <>
          <p className="mb-4 text-sm text-[#bacbb9]">
            Receba um aviso as {config!.reminderHour}h quando sua sequencia estiver
            para quebrar.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={toggle}
              disabled={busy}
              className={`flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-black uppercase tracking-widest disabled:opacity-60 ${
                enabled ? "border border-[#3b4740] text-[#d7ded2]" : "bg-[#00e676] text-[#003318]"
              }`}
            >
              {enabled ? <BellOff size={18} /> : <Bell size={18} />}
              {enabled ? "Desativar" : "Ativar lembretes"}
            </button>
            {enabled && (
              <button
                onClick={sendTest}
                disabled={busy}
                className="rounded-2xl px-2 py-3 text-sm font-black uppercase tracking-widest text-[#00e676] disabled:opacity-60"
              >
                Enviar teste
              </button>
            )}
          </div>
        </>
      )}
      {showInstall && (
        <button
          onClick={() => run(async () => void (await promptInstall()))}
          className="mt-4 flex items-center gap-2 text-sm font-black uppercase tracking-widest text-[#00e676]"
        >
          <Download size={18} /> Instalar o app
        </button>
      )}
      {message && <p className="mt-4 text-sm text-[#75ff9e]">{message}</p>}
      {error && (
        <p className="mt-4 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-100">
          {error}
        </p>
      )}
    </section>
  );
}
