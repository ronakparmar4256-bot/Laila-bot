import { redisService } from "./redis";
import { firebaseService } from "./firebase";

export type StorageBackend = "redis" | "firebase" | "local";

export const memoryStore = {
  getBackend: (): StorageBackend => {
    if (redisService.isConfigured()) return "redis";
    if (firebaseService.isConfigured()) return "firebase";
    return "local";
  },

  isCloudConfigured: (): boolean => {
    return redisService.isConfigured() || firebaseService.isConfigured();
  },

  isRedisConfigured: (): boolean => redisService.isConfigured(),

  isFirebaseConfigured: (): boolean => firebaseService.isConfigured(),

  getMemories: async () => {
    if (redisService.isConfigured()) {
      const redisList = await redisService.getMemories();
      if (redisList !== null) return redisList;
    }
    return firebaseService.getMemories();
  },

  addMemory: async (text: string, category: "fact" | "preference" | "chat" = "fact") => {
    if (redisService.isConfigured()) {
      const redisItem = await redisService.addMemory(text, category);
      if (redisItem !== null) return redisItem;
    }
    return firebaseService.addMemory(text, category);
  },

  deleteMemory: async (id: string) => {
    if (redisService.isConfigured()) {
      const deleted = await redisService.deleteMemory(id);
      if (deleted !== null) return deleted;
    }
    return firebaseService.deleteMemory(id);
  },

  getChatHistory: async (limitCount = 50) => {
    if (redisService.isConfigured()) {
      const redisChats = await redisService.getChatHistory(limitCount);
      if (redisChats !== null) return redisChats;
    }
    return firebaseService.getChatHistory(limitCount);
  },

  addChatMessage: async (role: "user" | "model", content: string) => {
    if (redisService.isConfigured()) {
      const redisMsg = await redisService.addChatMessage(role, content);
      if (redisMsg !== null) return redisMsg;
    }
    return firebaseService.addChatMessage(role, content);
  },

  clearChatHistory: async () => {
    if (redisService.isConfigured()) {
      const cleared = await redisService.clearChatHistory();
      if (cleared !== null) return cleared;
    }
    return firebaseService.clearChatHistory();
  },
};
