import { todayInTimezone } from "./achievements";
import { buildHeatmap } from "./heatmap";
import type { DashboardData } from "./types";

// Imagem no formato de story (9:16) desenhada no navegador, sem servidor.
export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1920;

const GREEN = "#00e676";
const FONT = "Lexend, system-ui, sans-serif";
const HEAT_COLORS = ["#26252a", "rgba(0,230,118,0.3)", "rgba(0,230,118,0.55)", "rgba(0,230,118,0.8)", GREEN];
const FROZEN_COLOR = "rgba(127,216,255,0.6)";

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, weight: number, size: number) {
  let current = size;
  ctx.font = `${weight} ${current}px ${FONT}`;
  while (ctx.measureText(text).width > maxWidth && current > 20) {
    current -= 4;
    ctx.font = `${weight} ${current}px ${FONT}`;
  }
}

export async function drawShareCard(data: DashboardData) {
  await Promise.all([
    document.fonts.load(`800 100px Lexend`),
    document.fonts.load(`600 40px Lexend`),
  ]).catch(() => null);

  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponivel.");
  const { user } = data;
  const center = CARD_WIDTH / 2;

  // Fundo com brilho verde
  ctx.fillStyle = "#0e0e10";
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  const glow = ctx.createRadialGradient(center, 720, 40, center, 720, 900);
  glow.addColorStop(0, "rgba(0,230,118,0.28)");
  glow.addColorStop(1, "rgba(0,230,118,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Cabecalho
  const logo = await loadImage("/logo.png").catch(() => null);
  if (logo) ctx.drawImage(logo, center - 80, 110, 160, 160);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = GREEN;
  ctx.font = `800 64px ${FONT}`;
  ctx.fillText("FITQUEST", center, 345);

  // Sequencia
  ctx.font = `120px ${FONT}`;
  ctx.fillText("🔥", center, 560);
  ctx.shadowColor = "rgba(0,230,118,0.7)";
  ctx.shadowBlur = 60;
  fitText(ctx, String(user.streak), 900, 800, 380);
  ctx.fillText(String(user.streak), center, 900);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 72px ${FONT}`;
  ctx.fillText(user.streak === 1 ? "DIA SEGUIDO" : "DIAS SEGUIDOS", center, 1000);
  ctx.fillStyle = "#bacbb9";
  ctx.font = `600 40px ${FONT}`;
  ctx.fillText(user.streak > 0 ? "de treino sem parar" : "comecando a jornada", center, 1062);

  // Estatisticas
  const stats = [
    { label: "LEVEL", value: String(user.level) },
    { label: "XP", value: user.xp.toLocaleString("pt-BR") },
    { label: "DIAS", value: String(user.totalWorkouts) },
  ];
  const boxW = 290;
  const gap = 30;
  const startX = center - (boxW * 3 + gap * 2) / 2;
  stats.forEach((stat, index) => {
    const x = startX + index * (boxW + gap);
    ctx.fillStyle = "#1c1b1d";
    roundRect(ctx, x, 1140, boxW, 190, 36);
    ctx.fill();
    ctx.strokeStyle = "#353437";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    fitText(ctx, stat.value, boxW - 40, 800, 76);
    ctx.fillText(stat.value, x + boxW / 2, 1240);
    ctx.fillStyle = GREEN;
    ctx.font = `800 34px ${FONT}`;
    ctx.fillText(stat.label, x + boxW / 2, 1295);
  });

  // Calendario das ultimas semanas
  const columns = buildHeatmap(data.workouts, todayInTimezone(user.timezone), 16, data.frozenDates);
  const cell = 46;
  const cellGap = 10;
  const gridW = columns.length * (cell + cellGap) - cellGap;
  const gridX = center - gridW / 2;
  const gridY = 1410;
  ctx.fillStyle = "#1c1b1d";
  roundRect(ctx, gridX - 40, gridY - 40, gridW + 80, 7 * (cell + cellGap) - cellGap + 80, 40);
  ctx.fill();
  columns.forEach((column, col) => {
    column.forEach((day, row) => {
      if (day.future) return;
      ctx.fillStyle = day.count === 0 && day.frozen ? FROZEN_COLOR : HEAT_COLORS[day.level];
      roundRect(ctx, gridX + col * (cell + cellGap), gridY + row * (cell + cellGap), cell, cell, 9);
      ctx.fill();
    });
  });

  // Rodape
  ctx.fillStyle = "#d7ded2";
  ctx.font = `600 38px ${FONT}`;
  const handle = user.username.startsWith("@") ? user.username : `@${user.username}`;
  fitText(ctx, `${handle} no FitQuest`, 900, 600, 38);
  ctx.fillText(`${handle} no FitQuest`, center, 1840);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Falha ao gerar imagem."))), "image/png");
  });
}

export async function shareOrDownload(blob: Blob) {
  const file = new File([blob], "fitquest-sequencia.png", { type: "image/png" });
  // No celular abre a folha de compartilhar (Instagram, WhatsApp...); no PC, baixa o arquivo.
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text: "Minha sequencia no FitQuest 🔥" });
      return "shared";
    } catch (error) {
      if ((error as DOMException).name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "downloaded";
}
