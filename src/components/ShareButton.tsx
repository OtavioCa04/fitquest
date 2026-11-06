import { useEffect, useState } from "react";
import { Share2, X } from "lucide-react";
import { drawShareCard, shareOrDownload } from "../share-card";
import type { DashboardData } from "../types";

export function ShareButton({ data }: { data: DashboardData }) {
  const [open, setOpen] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let url = "";
    setError("");
    drawShareCard(data)
      .then((next) => {
        url = URL.createObjectURL(next);
        setBlob(next);
        setPreview(url);
      })
      .catch(() => setError("Nao foi possivel gerar a imagem."));
    return () => {
      if (url) URL.revokeObjectURL(url);
      setPreview("");
      setBlob(null);
    };
  }, [open, data]);

  const share = async () => {
    if (!blob) return;
    const result = await shareOrDownload(blob);
    if (result !== "cancelled") setOpen(false);
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-2xl border border-[#00e676]/40 px-3 py-2 text-xs font-black uppercase tracking-widest text-[#00e676]"
      >
        <Share2 size={16} /> Compartilhar
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-5" onClick={() => setOpen(false)}>
          <div
            className="flex max-h-full w-full max-w-sm flex-col items-center gap-4"
            onClick={(event) => event.stopPropagation()}
          >
            <button onClick={() => setOpen(false)} className="self-end text-[#d7ded2]" aria-label="Fechar">
              <X size={28} />
            </button>
            {preview ? (
              <img
                src={preview}
                alt="Imagem da sua sequencia para compartilhar"
                className="max-h-[65vh] rounded-3xl border border-[#353437]"
              />
            ) : (
              <p className="py-20 text-[#bacbb9]">{error || "Gerando imagem..."}</p>
            )}
            <button
              onClick={share}
              disabled={!blob}
              className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#00e676] text-lg font-black uppercase tracking-widest text-[#003318] disabled:opacity-50"
            >
              <Share2 size={20} /> Compartilhar
            </button>
          </div>
        </div>
      )}
    </>
  );
}
