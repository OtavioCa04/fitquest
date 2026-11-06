import type { NextFunction, Request, Response } from "express";
import { formatDate } from "./achievements";
import type { Intensity } from "./server-types";

// Erro de entrada do usuario: a mensagem pode ser mostrada para o cliente.
export class ValidationError extends Error {}

export const MAX_WORKOUTS_PER_DAY = 5;
export const MAX_BACKDATE_DAYS = 7;

const INTENSITIES: Intensity[] = ["Leve", "Moderado", "Intenso"];
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export function requireString(value: unknown, field: string, min = 1) {
  if (typeof value !== "string" || value.trim().length < min) {
    throw new ValidationError(`Campo obrigatorio invalido: ${field}`);
  }
  return value.trim();
}

export function optionalString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function xpForIntensity(intensity: Intensity) {
  return { Leve: 25, Moderado: 50, Intenso: 75 }[intensity] || 50;
}

function isRealDate(value: string) {
  const parsed = new Date(`${value}T00:00:00`);
  return !Number.isNaN(parsed.getTime()) && formatDate(parsed) === value;
}

// `currentDate` e a data atual do treino quando ele esta sendo editado: manter a mesma data
// e sempre permitido, mesmo que ela ja tenha saido da janela de dias retroativos.
export function parseWorkoutInput(body: Record<string, unknown>, now = new Date(), currentDate?: string) {
  const intensity = requireString(body.intensity, "intensity") as Intensity;
  if (!INTENSITIES.includes(intensity)) throw new ValidationError("Intensidade invalida.");

  const date = requireString(body.date, "date");
  if (!dateRegex.test(date) || !isRealDate(date)) {
    throw new ValidationError("Data invalida. Use o formato YYYY-MM-DD.");
  }

  const today = formatDate(now);
  const oldest = new Date(now);
  oldest.setDate(oldest.getDate() - MAX_BACKDATE_DAYS);
  if (date > today) throw new ValidationError("Nao e possivel cadastrar treinos no futuro.");
  if (date !== currentDate && date < formatDate(oldest)) {
    throw new ValidationError(`So e possivel cadastrar treinos dos ultimos ${MAX_BACKDATE_DAYS} dias.`);
  }

  const startTime = requireString(body.startTime, "startTime");
  const endTime = requireString(body.endTime, "endTime");
  if (!timeRegex.test(startTime) || !timeRegex.test(endTime)) {
    throw new ValidationError("Hora invalida. Use o formato HH:mm.");
  }
  if (endTime <= startTime) throw new ValidationError("O horario de fim precisa ser depois do inicio.");

  return {
    type: requireString(body.type, "type", 2),
    date,
    startTime,
    endTime,
    intensity,
    detail: optionalString(body.detail) || intensity,
    xp: xpForIntensity(intensity),
  };
}

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

// Express 4 nao captura promises rejeitadas: sem isso um erro do MySQL derruba o processo.
export function asyncHandler(handler: AsyncHandler) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res, next).catch(next);
  };
}

export function errorHandler(error: unknown, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof ValidationError) {
    res.status(400).json({ error: error.message });
    return;
  }
  // Erros do body-parser (JSON malformado, corpo grande demais) ja trazem status 4xx.
  const status = (error as { status?: number }).status;
  if (status && status >= 400 && status < 500) {
    res.status(status).json({ error: "Requisicao invalida." });
    return;
  }
  console.error("Erro na API:", error);
  res.status(500).json({ error: "Erro interno do servidor." });
}
