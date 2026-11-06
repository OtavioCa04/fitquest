import { addDays, calculateStreak, formatDate, formatTime, workoutKm } from "./achievements";

// Missoes diarias e desafios semanais. A escolha do dia/semana e deterministica
// (mesma data = mesmas missoes para todo mundo), entao servidor e app chegam
// sempre na mesma lista sem precisar guardar nada.

export type MissionWorkout = {
  date: string | Date;
  type: string;
  detail: string;
  intensity: string;
  start_time?: string;
  startTime?: string;
  end_time?: string;
  endTime?: string;
};

export type Mission = {
  id: string;
  title: string;
  description: string;
  icon: string;
  progress: number;
  target: number;
  reward: number;
  suffix?: string;
  completed: boolean;
};

type Template = {
  id: string;
  title: string;
  description: string;
  icon: string;
  target: number;
  reward: number;
  suffix?: string;
  progress: (ctx: Context) => number;
};

type Context = {
  workouts: MissionWorkout[]; // so os do periodo (dia ou semana)
  all: MissionWorkout[];
  date: string; // hoje
};

export const DAILY_FIXED_COUNT = 1;
export const DAILY_ROTATING_COUNT = 2;
export const WEEKLY_COUNT = 2;
export const WEEKLY_PREFIX = "weekly:";

const STRENGTH = /muscula|crossfit|luta/i;
const CARDIO = /corrida|caminh|bike|cicl|nata|hiit/i;

function startHour(workout: MissionWorkout) {
  return Number(formatTime(workout.start_time || workout.startTime || "00:00").slice(0, 2));
}

export function workoutMinutes(workout: MissionWorkout) {
  const toMinutes = (value: string) => {
    const [hours, minutes] = formatTime(value).split(":").map(Number);
    return hours * 60 + minutes;
  };
  const start = toMinutes(workout.start_time || workout.startTime || "00:00");
  const end = toMinutes(workout.end_time || workout.endTime || "00:00");
  return Math.max(0, end - start);
}

const km = (ctx: Context) => Math.round(ctx.workouts.reduce((sum, w) => sum + workoutKm(w), 0) * 10) / 10;
const minutes = (ctx: Context) => ctx.workouts.reduce((sum, w) => sum + workoutMinutes(w), 0);
const count = (ctx: Context, test: (w: MissionWorkout) => boolean) => ctx.workouts.filter(test).length;
const activeDays = (ctx: Context) => new Set(ctx.workouts.map((w) => formatDate(w.date))).size;

const DAILY_FIXED: Template[] = [
  {
    id: "daily-workout",
    title: "Treino do dia",
    description: "Cadastre 1 treino hoje",
    icon: "dumbbell",
    target: 1,
    reward: 120,
    progress: (ctx) => ctx.workouts.length,
  },
];

export const DAILY_POOL: Template[] = [
  {
    id: "early-bird",
    title: "Madrugador",
    description: "Comece um treino antes das 08:00",
    icon: "sunrise",
    target: 1,
    reward: 90,
    progress: (ctx) => count(ctx, (w) => startHour(w) < 8),
  },
  {
    id: "night-owl",
    title: "Treino noturno",
    description: "Comece um treino depois das 18:00",
    icon: "moon",
    target: 1,
    reward: 90,
    progress: (ctx) => count(ctx, (w) => startHour(w) >= 18),
  },
  {
    id: "daily-km",
    title: "Km acumulado",
    description: "Some 5 km em corrida, caminhada ou bike",
    icon: "route",
    target: 5,
    reward: 150,
    suffix: "km",
    progress: km,
  },
  {
    id: "daily-km-3",
    title: "Passeio ativo",
    description: "Some 3 km em corrida, caminhada ou bike",
    icon: "route",
    target: 3,
    reward: 100,
    suffix: "km",
    progress: km,
  },
  {
    id: "streak-3",
    title: "Ritmo constante",
    description: "Esteja com 3 dias em sequencia",
    icon: "calendar",
    target: 3,
    reward: 180,
    progress: (ctx) => calculateStreak(ctx.all.map((w) => ({ date: formatDate(w.date) })), ctx.date),
  },
  {
    id: "go-hard",
    title: "Sem moleza",
    description: "Faca 1 treino Intenso",
    icon: "flame",
    target: 1,
    reward: 120,
    progress: (ctx) => count(ctx, (w) => w.intensity === "Intenso"),
  },
  {
    id: "long-session",
    title: "Sessao longa",
    description: "Treine 45 minutos ou mais de uma vez",
    icon: "clock",
    target: 45,
    reward: 130,
    suffix: "min",
    progress: (ctx) => Math.max(0, ...ctx.workouts.map(workoutMinutes)),
  },
  {
    id: "double",
    title: "Dose dupla",
    description: "Cadastre 2 treinos no dia",
    icon: "repeat",
    target: 2,
    reward: 150,
    progress: (ctx) => ctx.workouts.length,
  },
  {
    id: "strength",
    title: "Forca total",
    description: "Faca musculacao, crossfit ou luta",
    icon: "dumbbell",
    target: 1,
    reward: 100,
    progress: (ctx) => count(ctx, (w) => STRENGTH.test(w.type)),
  },
  {
    id: "cardio",
    title: "Coracao acelerado",
    description: "Faca corrida, caminhada, bike, natacao ou HIIT",
    icon: "heart",
    target: 1,
    reward: 100,
    progress: (ctx) => count(ctx, (w) => CARDIO.test(w.type)),
  },
];

export const WEEKLY_POOL: Template[] = [
  {
    id: "week-4-days",
    title: "Semana consistente",
    description: "Treine em 4 dias diferentes",
    icon: "calendar",
    target: 4,
    reward: 400,
    suffix: "dias",
    progress: activeDays,
  },
  {
    id: "week-5-days",
    title: "Quase todo dia",
    description: "Treine em 5 dias diferentes",
    icon: "calendar",
    target: 5,
    reward: 550,
    suffix: "dias",
    progress: activeDays,
  },
  {
    id: "week-15-km",
    title: "Maratonista em treino",
    description: "Some 15 km em corrida, caminhada ou bike",
    icon: "route",
    target: 15,
    reward: 450,
    suffix: "km",
    progress: km,
  },
  {
    id: "week-3-intense",
    title: "Treinamento de heroi",
    description: "Complete 3 treinos Intensos",
    icon: "flame",
    target: 3,
    reward: 400,
    progress: (ctx) => count(ctx, (w) => w.intensity === "Intenso"),
  },
  {
    id: "week-180-min",
    title: "Tres horas de suor",
    description: "Some 180 minutos de treino",
    icon: "clock",
    target: 180,
    reward: 400,
    suffix: "min",
    progress: minutes,
  },
  {
    id: "week-3-types",
    title: "Atleta completo",
    description: "Faca 3 tipos diferentes de treino",
    icon: "shuffle",
    target: 3,
    reward: 350,
    suffix: "tipos",
    progress: (ctx) => new Set(ctx.workouts.map((w) => w.type.trim().toLowerCase())).size,
  },
];

// Semana de segunda a domingo que contem a data.
export function weekRange(date: string) {
  const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(date, -weekday);
  return { start, end: addDays(start, 6) };
}

function seedFrom(text: string) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// Sorteio reprodutivel: mesma "seed" sempre escolhe os mesmos itens.
export function pickRotating<T>(pool: T[], seed: string, amount: number) {
  let state = seedFrom(seed) || 1;
  const random = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, amount);
}

function evaluate(template: Template, ctx: Context, idPrefix = ""): Mission {
  const progress = template.progress(ctx);
  return {
    id: idPrefix + template.id,
    title: template.title,
    description: template.description,
    icon: template.icon,
    progress,
    target: template.target,
    reward: template.reward,
    suffix: template.suffix,
    completed: progress >= template.target,
  };
}

export function dailyMissionTemplates(date: string) {
  return [...DAILY_FIXED, ...pickRotating(DAILY_POOL, `day:${date}`, DAILY_ROTATING_COUNT)];
}

export function buildDailyMissions(workouts: MissionWorkout[], date: string): Mission[] {
  const ctx = { workouts: workouts.filter((w) => formatDate(w.date) === date), all: workouts, date };
  return dailyMissionTemplates(date).map((template) => evaluate(template, ctx));
}

export function buildWeeklyChallenges(workouts: MissionWorkout[], date: string): Mission[] {
  const { start, end } = weekRange(date);
  const inWeek = workouts.filter((w) => {
    const day = formatDate(w.date);
    return day >= start && day <= end;
  });
  const ctx = { workouts: inWeek, all: workouts, date };
  return pickRotating(WEEKLY_POOL, `week:${start}`, WEEKLY_COUNT).map((template) =>
    evaluate(template, ctx, WEEKLY_PREFIX),
  );
}
