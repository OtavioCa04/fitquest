import express from "express";
import { userToday } from "../dto";
import {
  FriendError,
  acceptFriendRequest,
  listFriends,
  normalizeHandle,
  removeFriendship,
  sendFriendRequest,
  weeklyRanking,
} from "../friends";
import { authRequired } from "../middleware";

export const friendsRouter = express.Router();

function parseUserId(value: string) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new FriendError("Usuario invalido.", 400);
  return id;
}

// Erros "esperados" (nao encontrado, ja sao amigos...) viram o status certo.
function friendErrors(handler: Parameters<typeof authRequired>[0]): Parameters<typeof authRequired>[0] {
  return async (req, res, user) => {
    try {
      await handler(req, res, user);
    } catch (error) {
      if (error instanceof FriendError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      throw error;
    }
  };
}

friendsRouter.get("/", authRequired(async (_req, res, user) => {
  res.json(await listFriends(user.id));
}));

friendsRouter.get("/ranking", authRequired(async (_req, res, user) => {
  res.json(await weeklyRanking(user.id, userToday(user)));
}));

friendsRouter.post("/requests", authRequired(friendErrors(async (req, res, user) => {
  const status = await sendFriendRequest(user.id, normalizeHandle(req.body?.username));
  res.status(201).json({ status, ...(await listFriends(user.id)) });
})));

friendsRouter.post("/requests/:userId/accept", authRequired(friendErrors(async (req, res, user) => {
  await acceptFriendRequest(user.id, parseUserId(req.params.userId));
  res.json(await listFriends(user.id));
})));

friendsRouter.delete("/:userId", authRequired(friendErrors(async (req, res, user) => {
  await removeFriendship(user.id, parseUserId(req.params.userId));
  res.json(await listFriends(user.id));
})));
