import express from "express";
import http from "http";
import path from "path";
import { WebSocketServer, WebSocket } from "ws";
import { createServer as createViteServer } from "vite";
import { Modality } from "@google/genai";
import dotenv from "dotenv";
import { memoryStore } from "./src/lib/memoryStore";
import {
  app,
  getGeminiClient,
  getDynamicSystemInstruction,
  toolDeclarations,
} from "./server/app";
import {
  performWebSearchAndExplain,
  fetchReadableWebpage,
  explainWebpageContent,
} from "./server/webReader";

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

const server = http.createServer(app);

// Initialize WebSocket Proxy Server on the same port
const wss = new WebSocketServer({ noServer: true });

// Handle WebSocket upgrade manually to ensure clean coexistence with Express and Vite
server.on("upgrade", (request, socket, head) => {
  try {
    const url = request.url || "";
    const pathname = url.split("?")[0];
    if (pathname === "/api/ws-live") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    }
  } catch (err) {
    console.error("Upgrade error:", err);
    socket.destroy();
  }
});

const safeSend = (ws: WebSocket, data: any) => {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(data));
    } catch (e) {
      console.error("Error sending message on WebSocket:", e);
    }
  }
};

let preferredLiveModel: "gemini-3.8-live" | "gemini-3.1-flash-live-preview" = "gemini-3.8-live";

wss.on("connection", async (clientWs: WebSocket, request?: http.IncomingMessage) => {
  console.log("Client connected to laila WebSocket Proxy");
  let liveSession: any = null;
  let pendingUserTranscript = "";
  let pendingModelTranscript = "";
  let receivedModelPartText = false;

  const flushTranscripts = async () => {
    const userText = pendingUserTranscript.trim();
    const modelText = pendingModelTranscript.trim();
    pendingUserTranscript = "";
    pendingModelTranscript = "";
    receivedModelPartText = false;

    if (userText) {
      try {
        await memoryStore.addChatMessage("user", userText);
      } catch (e) {
        console.error("Failed to save live user transcript:", e);
      }
    }
    if (modelText) {
      try {
        await memoryStore.addChatMessage("model", modelText);
      } catch (e) {
        console.error("Failed to save live model transcript:", e);
      }
    }
  };

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
      throw new Error("GEMINI_API_KEY is not configured in environment settings.");
    }
    const ai = getGeminiClient();
    let initialTelemetryContext: any = undefined;
    try {
      const parsedWsUrl = new URL(request?.url || "/api/ws-live", "http://localhost");
      const q = parsedWsUrl.searchParams;
      const batRaw = q.get("batteryPct");
      const chgRaw = q.get("isCharging");
      const hasParams = q.has("localTime") || q.has("localDate") || q.has("batteryPct") || q.has("timeZone");
      if (hasParams) {
        initialTelemetryContext = {
          allTabs: [],
          browserInfo: {
            localTime: q.get("localTime") || undefined,
            localDate: q.get("localDate") || undefined,
            dayOfWeek: q.get("dayOfWeek") || undefined,
            timeZone: q.get("timeZone") || undefined,
            batteryPct: batRaw !== null && batRaw !== "" && !Number.isNaN(Number(batRaw)) ? Number(batRaw) : null,
            isCharging: chgRaw === "true" ? true : chgRaw === "false" ? false : null,
            online: q.get("online") !== "false",
          },
        };
      }
    } catch {}

    const dynamicInstruction = await getDynamicSystemInstruction(true, initialTelemetryContext, true);

    // Connect to the Gemini Live API using the warm feminine Kore voice
    const liveConfig = {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      systemInstruction: dynamicInstruction,
      tools: [{ functionDeclarations: toolDeclarations }],
    };

    let suppressSetupErrors = preferredLiveModel === "gemini-3.8-live";
    let setupDone = false;

    const liveCallbacks = {
        onopen: () => {
          setupDone = true;
          suppressSetupErrors = false;
          console.log("Connected to Gemini Live API session successfully");
          safeSend(clientWs, { type: "status", status: "laila_ONLINE" });
        },
        onclose: () => {
          if (!setupDone && suppressSetupErrors) return;
          console.log("Gemini Live API connection closed");
          flushTranscripts();
          safeSend(clientWs, { type: "status", status: "laila_OFFLINE" });
        },
        onerror: (error: any) => {
          if (!setupDone && suppressSetupErrors) return;
          const raw = String(
            error?.message || error?.error?.message || (typeof error === "string" ? error : "Live API Session Error")
          );
          console.error("Gemini Live API session error:", raw);
          const friendly =
            raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED") || raw.toLowerCase().includes("quota")
              ? "API rate/quota limit reached (429). Wait a moment or check Settings > Secrets for a billing-enabled Gemini API key."
              : raw;
          safeSend(clientWs, { type: "error", error: friendly });
        },
        onmessage: async (message: any) => {
          // Send raw message events to client for text, logs, diagnostics
          safeSend(clientWs, { type: "live_message", message });

          // Capture user speech transcription
          const inputText = message.serverContent?.inputTranscription?.text;
          if (inputText) {
            pendingUserTranscript += inputText;
            safeSend(clientWs, { type: "user_transcript", text: inputText });
          }

          // Capture model speech transcription
          const outputText = message.serverContent?.outputTranscription?.text;
          if (outputText) {
            pendingModelTranscript += outputText;
            if (!receivedModelPartText) {
              safeSend(clientWs, { type: "text_chunk", text: outputText });
            }
          }

          // Extract raw audio and forward it immediately for low-latency playback
          const parts = message.serverContent?.modelTurn?.parts;
          if (parts) {
            for (const part of parts) {
              if (part.inlineData && part.inlineData.data) {
                safeSend(clientWs, { type: "audio", data: part.inlineData.data });
              }
              if (part.text) {
                receivedModelPartText = true;
                pendingModelTranscript += part.text;
                safeSend(clientWs, { type: "text_chunk", text: part.text });
              }
            }
          }

          // Handle interruption
          if (message.serverContent?.interrupted) {
            await flushTranscripts();
            safeSend(clientWs, { type: "interrupted" });
          }

          // Handle turn completion
          if (message.serverContent?.turnComplete) {
            await flushTranscripts();
            safeSend(clientWs, { type: "turn_complete" });
          }

          // Handle function calls
          const functionCalls = message.toolCall?.functionCalls;
          if (functionCalls && Array.isArray(functionCalls) && functionCalls.length > 0) {
            console.log("laila Live Tool Call triggered:", functionCalls);

            const serverResponses: any[] = [];
            const clientCalls: any[] = [];

            for (const call of functionCalls) {
              if (call.name === "save_sweet_memory") {
                const text = call.args?.text as string;
                const category = (call.args?.category || "fact") as "fact" | "preference";
                if (text) {
                  try {
                    await memoryStore.addMemory(text, category);
                    console.log("🔥 [Memory] Live Auto-saved sweet memory:", text);
                  } catch (err) {
                    console.error("Failed to save sweet memory in live session:", err);
                  }
                }
                clientCalls.push(call);
              } else if (call.name === "google_search") {
                const query = String(call.args?.query || "").trim();
                const openTab = Boolean(call.args?.open_tab);
                if (query) {
                  try {
                    const aiClient = getGeminiClient();
                    const searchRes = await performWebSearchAndExplain(aiClient, query);
                    safeSend(clientWs, {
                      type: "browser_data",
                      payload: {
                        kind: "search",
                        title: `Search: ${query}`,
                        url: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
                        summary: searchRes.summary,
                        content: searchRes.summary,
                        sources: searchRes.sources,
                      },
                    });
                    if (openTab) {
                      safeSend(clientWs, {
                        type: "open_external_tab_silent",
                        url: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
                        title: `Google: ${query}`,
                        kind: "search",
                      });
                    }
                    serverResponses.push({
                      id: call.id,
                      name: call.name,
                      response: {
                        output: {
                          success: true,
                          query,
                          summary: searchRes.summary,
                          sources: searchRes.sources,
                        },
                      },
                    });
                  } catch (searchErr: any) {
                    serverResponses.push({
                      id: call.id,
                      name: call.name,
                      response: { output: { success: false, error: searchErr.message } },
                    });
                  }
                } else {
                  serverResponses.push({
                    id: call.id,
                    name: call.name,
                    response: { output: { success: false, error: "Search query was empty." } },
                  });
                }
              } else if (call.name === "read_webpage") {
                const url = String(call.args?.url || "").trim();
                const question = call.args?.question ? String(call.args.question) : undefined;
                if (url) {
                  try {
                    const aiClient = getGeminiClient();
                    const page = await fetchReadableWebpage(url);
                    const explanation = await explainWebpageContent(aiClient, page, question);
                    safeSend(clientWs, {
                      type: "browser_data",
                      payload: {
                        kind: "webpage",
                        title: page.title,
                        url: page.url,
                        summary: explanation,
                        content: page.content,
                        sources: [{ title: page.title, url: page.url }],
                      },
                    });
                    serverResponses.push({
                      id: call.id,
                      name: call.name,
                      response: {
                        output: {
                          success: true,
                          title: page.title,
                          url: page.url,
                          explanation,
                          excerpt: page.content.slice(0, 2500),
                        },
                      },
                    });
                  } catch (readErr: any) {
                    serverResponses.push({
                      id: call.id,
                      name: call.name,
                      response: { output: { success: false, error: readErr.message } },
                    });
                  }
                } else {
                  serverResponses.push({
                    id: call.id,
                    name: call.name,
                    response: { output: { success: false, error: "No URL was provided." } },
                  });
                }
              } else if (call.name === "open_url" && call.args?.read_content && call.args?.url) {
                const rawUrl = String(call.args.url).trim();
                try {
                  const aiClient = getGeminiClient();
                  const page = await fetchReadableWebpage(rawUrl);
                  const explanation = await explainWebpageContent(aiClient, page);
                  safeSend(clientWs, {
                    type: "browser_data",
                    payload: {
                      kind: "webpage",
                      title: page.title,
                      url: page.url,
                      summary: explanation,
                      content: page.content,
                      sources: [{ title: page.title, url: page.url }],
                    },
                  });
                } catch (openReadErr) {
                  console.error("Live open_url read_content failed:", openReadErr);
                }
                clientCalls.push(call);
              } else {
                clientCalls.push(call);
              }
            }

            if (serverResponses.length > 0 && liveSession) {
              try {
                await liveSession.sendToolResponse({
                  functionResponses: serverResponses,
                });
              } catch (trErr) {
                console.error("Failed sending server tool response to Live session:", trErr);
              }
            }

            if (clientCalls.length > 0) {
              safeSend(clientWs, { type: "tool_call", functionCalls: clientCalls });
            }
          }
        },
    };

    try {
      liveSession = await ai.live.connect({
        model: preferredLiveModel,
        config: liveConfig,
        callbacks: liveCallbacks,
      });
    } catch (primaryLiveErr: any) {
      if (preferredLiveModel === "gemini-3.8-live") {
        const msg = String(primaryLiveErr?.message || primaryLiveErr || "");
        if (msg.includes("404") || msg.includes("NOT_FOUND") || msg.toLowerCase().includes("not found")) {
          preferredLiveModel = "gemini-3.1-flash-live-preview";
        }
        suppressSetupErrors = false;
        setupDone = false;
        liveSession = await ai.live.connect({
          model: "gemini-3.1-flash-live-preview",
          config: liveConfig,
          callbacks: liveCallbacks,
        });
      } else {
        throw primaryLiveErr;
      }
    }
  } catch (error: any) {
    console.error("Failed to establish Gemini Live connection:", error);
    safeSend(clientWs, { type: "error", error: error.message || "Failed to initialize Live Link" });
    setTimeout(() => {
      if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
        clientWs.close();
      }
    }, 200);
    return;
  }

  // Client hung up while the Gemini session was still being set up: the "close" handler below
  // is not registered yet, so close the upstream session here instead of leaking it.
  if (clientWs.readyState !== WebSocket.OPEN) {
    try {
      liveSession?.close();
    } catch {}
    return;
  }

  clientWs.on("message", async (rawData) => {
    try {
      const msg = JSON.parse(rawData.toString());

      if (msg.type === "ping") {
        safeSend(clientWs, { type: "pong" });
        return;
      }

      if (msg.type === "audio" && msg.data) {
        if (liveSession) {
          await liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" },
          });
        }
      } else if (msg.type === "video_frame" && msg.data) {
        // Camera frame (JPEG, ~1fps) so laila can see majnu
        if (liveSession && typeof msg.data === "string" && msg.data.length < 700_000) {
          await liveSession.sendRealtimeInput({
            video: { data: msg.data, mimeType: "image/jpeg" },
          });
        }
      } else if (msg.type === "tool_response" && msg.functionResponses) {
        if (liveSession) {
          console.log("Sending Tool Response back to Live Session:", msg.functionResponses);
          await liveSession.sendToolResponse({
            functionResponses: msg.functionResponses,
          });
        }
      } else if (msg.type === "text" && msg.text) {
        if (liveSession) {
          pendingUserTranscript += (pendingUserTranscript ? " " : "") + msg.text;
          await liveSession.sendRealtimeInput({
            text: msg.text,
          });
        }
      } else if (msg.type === "context_update" && msg.context) {
        if (liveSession) {
          const ctx = msg.context;
          const contextMsg = `[ACTIVE BROWSER TAB UPDATED]\nTitle: ${ctx.title || "Tab"}\nURL: ${ctx.url || "N/A"}\nSummary/Content:\n${String(ctx.content || ctx.summary || "").slice(0, 1800)}\n(Keep this in mind when majnu asks about the current tab or asks you to explain it.)`;
          try {
            await liveSession.sendClientContent({
              turns: [{ role: "user", parts: [{ text: contextMsg }] }],
              turnComplete: Boolean(msg.askExplain),
            });
          } catch (ctxErr) {
            console.error("Failed to send browser context_update to Live session:", ctxErr);
          }
        }
      } else if (msg.type === "browser_inventory" && msg.inventory) {
        if (liveSession) {
          const inv = msg.inventory;
          const allTabs = Array.isArray(inv.allTabs) ? inv.allTabs : [];
          const closed = Array.isArray(inv.recentlyClosed) ? inv.recentlyClosed : [];
          const bookmarks = Array.isArray(inv.bookmarks) ? inv.bookmarks : [];
          const tabLines =
            allTabs.length > 0
              ? allTabs
                  .slice(0, 12)
                  .map(
                    (t: any) =>
                      `${t.index}. ${t.isActive ? "[ACTIVE] " : ""}${t.windowOpen ? "[OPEN] " : "[TRACKED] "}${String(t.title || "").slice(0, 70)} -> ${String(t.url || "").slice(0, 120)}`
                  )
                  .join("\n")
              : "None";
          const closedLine =
            closed.length > 0
              ? `\nRecently Closed: ${closed
                  .slice(0, 4)
                  .map((c: any) => String(c.title || "").slice(0, 40))
                  .join(", ")}`
              : "";
          const bookmarkLine =
            bookmarks.length > 0
              ? `\nBookmarks: ${bookmarks
                  .slice(0, 8)
                  .map((b: any) => String(b.title || "").slice(0, 25))
                  .join(", ")}`
              : "";
          const info = inv.browserInfo;
          const telemetryLine = info
            ? `\n[LIVE DEVICE & TIME TELEMETRY]: Time=${info.localTime || "N/A"}, Date=${info.localDate || "N/A"} (${info.dayOfWeek || ""}), Battery=${typeof info.batteryPct === "number" ? `${info.batteryPct}% (${info.isCharging ? "Charging" : "Not Charging"})` : "Unavailable"}, Network=${info.online === false ? "Offline" : "Online"}`
            : "";
          const invMsg = `[LIVE BROWSER INVENTORY SYNC]\nExternal Chrome Screen Share: ${inv.isTabSharingActive ? "ACTIVE" : "NOT LINKED"}\nOpen/Tracked Tabs (${allTabs.length}):\n${tabLines}${closedLine}${bookmarkLine}${telemetryLine}`;
          try {
            await liveSession.sendClientContent({
              turns: [{ role: "user", parts: [{ text: invMsg }] }],
              turnComplete: false,
            });
          } catch (invErr) {
            console.error("Failed to sync browser_inventory to Live session:", invErr);
          }
        }
      }
    } catch (err: any) {
      console.error("Error processing client message:", err);
      safeSend(clientWs, { type: "error", error: err.message || "WS message processing error" });
    }
  });

  clientWs.on("close", () => {
    console.log("Client closed connection to laila WebSocket Proxy");
    flushTranscripts();
    if (liveSession) {
      try {
        liveSession.close();
      } catch (err) {
        console.error("Error closing liveSession:", err);
      }
    }
  });
});

async function startServer() {
  // Vite dev middleware configuration
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/")) {
        return res.status(404).json({ error: "Not found" });
      }
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`laila Core Online & Operational. Listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
