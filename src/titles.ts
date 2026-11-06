// Titulo do usuario conforme o level (1 level a cada 1000 XP).
export const TITLES = [
  { level: 1, title: "Iniciante" },
  { level: 2, title: "Aprendiz" },
  { level: 3, title: "Atleta em Treino" },
  { level: 4, title: "Desbravador" },
  { level: 5, title: "Guerreiro Fitness" },
  { level: 7, title: "Mestre da Trilha" },
  { level: 10, title: "Lenda do Treino" },
  { level: 15, title: "Tita" },
  { level: 20, title: "Imortal" },
];

export function titleForLevel(level: number) {
  let current = TITLES[0];
  for (const entry of TITLES) {
    if (level >= entry.level) current = entry;
  }
  return current.title;
}

// Proximo titulo a desbloquear, ou null se ja tem o ultimo.
export function nextTitle(level: number) {
  return TITLES.find((entry) => entry.level > level) ?? null;
}
