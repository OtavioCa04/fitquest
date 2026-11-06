import express from "express";
import { authRequired } from "../middleware";
import {
  deleteSubscription,
  isValidSubscription,
  pushPublicKey,
  reminderHour,
  saveSubscription,
  sendPushToUser,
} from "../push";
import { optionalString } from "../validation";

export const pushRouter = express.Router();

// publicKey null = servidor sem chaves VAPID; o app esconde a opcao de lembrete.
pushRouter.get("/config", (_req, res) => {
  res.json({ publicKey: pushPublicKey(), reminderHour: reminderHour() });
});

pushRouter.post("/subscribe", authRequired(async (req, res, user) => {
  if (!pushPublicKey()) {
    res.status(503).json({ error: "Lembretes indisponiveis neste servidor." });
    return;
  }
  if (!isValidSubscription(req.body)) {
    res.status(400).json({ error: "Inscricao de notificacao invalida." });
    return;
  }
  await saveSubscription(user.id, req.body);
  res.status(201).json({ ok: true });
}));

pushRouter.post("/unsubscribe", authRequired(async (req, res, user) => {
  const endpoint = optionalString(req.body.endpoint);
  if (endpoint) await deleteSubscription(user.id, endpoint);
  res.status(204).end();
}));

pushRouter.post("/test", authRequired(async (_req, res, user) => {
  const sent = await sendPushToUser(user.id, {
    title: "FitQuest",
    body: "Lembretes ativados! Vamos avisar quando sua sequencia estiver em risco.",
  });
  if (sent === 0) {
    res.status(404).json({ error: "Nenhum aparelho com notificacoes ativas." });
    return;
  }
  res.json({ sent });
}));
