import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { Mic, MicOff, Send, Radio, MessageSquare } from 'lucide-react';

import {
  AssistantState,
  AppTheme,
  SystemSettings,
  MessageLog,
  RedirectConfig,
  LatencyStats,
  ManagedTab,
  BrowserContextPayload,
  BrowserBookmark,
  TabInventoryItem,
} from './types';
import HUDOverlay from './components/HUDOverlay';
import KirtiCore from './components/KirtiCore';
import EarthCore from './components/EarthCore';
import GalaxyGirlCore from './components/GalaxyGirlCore';
import RedirectModal from './components/RedirectModal';
import ControllerHeader from './components/ControllerHeader';
import MemoryBank from './components/MemoryBank';
import SystemDiagnostics from './components/SystemDiagnostics';
import KeyboardChatPanel from './components/KeyboardChatPanel';

const STORAGE_TABS_KEY = 'laila_managed_tabs_v1';
const STORAGE_CLOSED_KEY = 'laila_closed_tabs_v1';
const STORAGE_BOOKMARKS_KEY = 'laila_bookmarks_v1';
const STORAGE_THEME_KEY = 'laila_ui_theme_v1';
const STORAGE_SETTINGS_KEY = 'laila_system_settings_v1';
const STORAGE_LOCAL_CHAT_KEY = 'laila_local_chat_v1';

const DEFAULT_BOOKMARKS: BrowserBookmark[] = [
  { id: 'bm_yt', title: 'YouTube', url: 'https://www.youtube.com', kind: 'youtube' },
  { id: 'bm_ggl', title: 'Google', url: 'https://www.google.com', kind: 'search' },
  { id: 'bm_gmail', title: 'Gmail', url: 'https://mail.google.com', kind: 'webpage' },
  { id: 'bm_gh', title: 'GitHub', url: 'https://github.com', kind: 'webpage' },
  { id: 'bm_spot', title: 'Spotify', url: 'https://open.spotify.com', kind: 'spotify' },
  { id: 'bm_gpt', title: 'ChatGPT', url: 'https://chatgpt.com', kind: 'webpage' },
  { id: 'bm_maps', title: 'Maps', url: 'https://maps.google.com', kind: 'webpage' },
  { id: 'bm_ig', title: 'Instagram', url: 'https://www.instagram.com', kind: 'webpage' },
];

const POPULAR_SITE_URLS: Record<string, string> = {
  youtube: 'https://www.youtube.com',
  yt: 'https://www.youtube.com',
  google: 'https://www.google.com',
  gmail: 'https://mail.google.com',
  mail: 'https://mail.google.com',
  github: 'https://github.com',
  spotify: 'https://open.spotify.com',
  whatsapp: 'https://web.whatsapp.com',
  instagram: 'https://www.instagram.com',
  insta: 'https://www.instagram.com',
  facebook: 'https://www.facebook.com',
  fb: 'https://www.facebook.com',
  netflix: 'https://www.netflix.com',
  amazon: 'https://www.amazon.in',
  flipkart: 'https://www.flipkart.com',
  chatgpt: 'https://chatgpt.com',
  reddit: 'https://www.reddit.com',
  twitter: 'https://x.com',
  x: 'https://x.com',
  linkedin: 'https://www.linkedin.com',
  maps: 'https://maps.google.com',
  drive: 'https://drive.google.com',
  docs: 'https://docs.google.com',
  wikipedia: 'https://www.wikipedia.org',
};

function safeReadStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function resolveSmartUrl(rawInput: string): string | null {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return null;
  const keyword = trimmed.toLowerCase().replace(/^www\./, '');
  const candidate = POPULAR_SITE_URLS[keyword]
    ? POPULAR_SITE_URLS[keyword]
    : /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export default function App() {
  // Theme & Settings state
  const [theme, setTheme] = useState<AppTheme>(() => {
    const saved = safeReadStorage<string>(STORAGE_THEME_KEY, 'ai-galaxy');
    if (saved === 'cyber-violet' || saved === 'global-earth' || saved === 'ai-galaxy') {
      return saved;
    }
    return 'ai-galaxy';
  });
  const [settings, setSettings] = useState<SystemSettings>(() =>
    safeReadStorage<SystemSettings>(STORAGE_SETTINGS_KEY, {
      soundEnabled: true,
      animationsEnabled: true,
      autoSpeak: true,
    })
  );
  const [isMuted, setIsMuted] = useState<boolean>(() => !settings.soundEnabled);
  const [isCameraOn, setIsCameraOn] = useState<boolean>(false);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isCameraOnRef = useRef<boolean>(false);
  const [isMemoriesOpen, setIsMemoriesOpen] = useState<boolean>(false);
  const [memories, setMemories] = useState<any[]>([]);
  const [isFirebaseConfigured, setIsFirebaseConfigured] = useState<boolean>(false);
  const [storageBackend, setStorageBackend] = useState<'redis' | 'firebase' | 'local'>('local');
  const [activeMode, setActiveMode] = useState<'voice' | 'keyboard'>('voice');
  const [assistantState, setAssistantState] = useState<AssistantState>('idle');

  // Managed Browser & Tab Reader state (persisted across reloads, controlled directly by laila)
  const [managedTabs, setManagedTabs] = useState<ManagedTab[]>(() =>
    safeReadStorage<ManagedTab[]>(STORAGE_TABS_KEY, [])
  );
  const [activeTabId, setActiveTabId] = useState<string | null>(() => {
    const initial = safeReadStorage<ManagedTab[]>(STORAGE_TABS_KEY, []);
    return initial[0]?.id || null;
  });
  const [recentlyClosed, setRecentlyClosed] = useState<
    Array<{ title: string; url: string; kind: ManagedTab['kind'] }>
  >(() => safeReadStorage(STORAGE_CLOSED_KEY, []));
  const [bookmarks, setBookmarks] = useState<BrowserBookmark[]>(() =>
    safeReadStorage<BrowserBookmark[]>(STORAGE_BOOKMARKS_KEY, DEFAULT_BOOKMARKS)
  );
  const [isTabSharingActive, setIsTabSharingActive] = useState<boolean>(false);
  const [latencyStats, setLatencyStats] = useState<LatencyStats>({
    ping: '14ms',
    sensors: 'LIVE',
    status: 'SYS_STANDBY'
  });

  // Chat/Logs storage (hydrated from localStorage for offline/instant persistence)
  const [logs, setLogs] = useState<MessageLog[]>(() =>
    safeReadStorage<MessageLog[]>(STORAGE_LOCAL_CHAT_KEY, [])
  );
  const [inputText, setInputText] = useState<string>('');

  // Browser redirect config
  const [redirectConfig, setRedirectConfig] = useState<RedirectConfig>({
    isOpen: false,
    toolName: '',
    args: null,
    functionCallId: ''
  });

  // Voice Link WS and Web Audio refs
  const [voiceLinkStatus, setVoiceLinkStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const wsRef = useRef<WebSocket | null>(null);

  // Audio recording (mic) refs
  const micStreamRef = useRef<MediaStream | null>(null);
  const micContextRef = useRef<AudioContext | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);

  // Audio output playback (speaker) refs
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const audioQueueRef = useRef<AudioBufferSourceNode[]>([]);
  const nextStartTimeRef = useRef<number>(0);
  const speakingTimeoutRef = useRef<any>(null);

  // Mute & Voice state refs to read inside async callbacks
  const isMutedRef = useRef<boolean>(isMuted);
  const voiceLinkStatusRef = useRef<'disconnected' | 'connecting' | 'connected'>(voiceLinkStatus);
  const logsRef = useRef<MessageLog[]>(logs);
  const managedTabsRef = useRef<ManagedTab[]>(managedTabs);
  const activeTabIdRef = useRef<string | null>(activeTabId);
  const recentlyClosedRef = useRef(recentlyClosed);
  const bookmarksRef = useRef(bookmarks);
  const isTabSharingActiveRef = useRef(isTabSharingActive);
  const tabWindowsRef = useRef<Record<string, Window | null>>({});
  const tabShareStreamRef = useRef<MediaStream | null>(null);
  const batteryStateRef = useRef<{ levelPct: number | null; charging: boolean | null }>({
    levelPct: null,
    charging: null,
  });
  const isLiveSessionReadyRef = useRef<boolean>(false);
  const userWantsConnectedRef = useRef<boolean>(false);
  const reconnectCountRef = useRef<number>(0);
  const pingIntervalRef = useRef<any>(null);
  const autoReconnectTimerRef = useRef<any>(null);

  // HTTP Voice Relay refs (fallback for Vercel Serverless)
  const httpVoiceActiveRef = useRef<boolean>(false);
  const httpVadRafRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const islailaSpeakingRef = useRef<boolean>(false);
  const isHttpProcessingRef = useRef<boolean>(false);
  const voiceOutputNodeRef = useRef<AudioNode | null>(null);
  const audioPlayChainRef = useRef<Promise<void>>(Promise.resolve());
  const keepAliveCtxRef = useRef<AudioContext | null>(null);
  const keepAliveAudioElRef = useRef<HTMLAudioElement | null>(null);
  const wakeLockRef = useRef<any>(null);
  const keepAliveActiveRef = useRef<boolean>(false);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_THEME_KEY, JSON.stringify(theme));
    } catch {}
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {}
  }, [settings]);

  useEffect(() => {
    voiceLinkStatusRef.current = voiceLinkStatus;
  }, [voiceLinkStatus]);

  useEffect(() => {
    logsRef.current = logs;
    try {
      const chatOnly = logs.filter((l) => l.role === 'user' || l.role === 'laila').slice(-40);
      window.localStorage.setItem(STORAGE_LOCAL_CHAT_KEY, JSON.stringify(chatOnly));
    } catch {}
  }, [logs]);

  useEffect(() => {
    managedTabsRef.current = managedTabs;
    try {
      const compactTabs = managedTabs.slice(0, 15).map((t) => ({
        ...t,
        content: t.content ? t.content.slice(0, 3500) : undefined,
      }));
      window.localStorage.setItem(STORAGE_TABS_KEY, JSON.stringify(compactTabs));
    } catch {}
  }, [managedTabs]);

  useEffect(() => {
    activeTabIdRef.current = activeTabId;
  }, [activeTabId]);

  useEffect(() => {
    recentlyClosedRef.current = recentlyClosed;
    try {
      window.localStorage.setItem(STORAGE_CLOSED_KEY, JSON.stringify(recentlyClosed.slice(0, 10)));
    } catch {}
  }, [recentlyClosed]);

  useEffect(() => {
    bookmarksRef.current = bookmarks;
    try {
      window.localStorage.setItem(STORAGE_BOOKMARKS_KEY, JSON.stringify(bookmarks.slice(0, 20)));
    } catch {}
  }, [bookmarks]);

  useEffect(() => {
    isTabSharingActiveRef.current = isTabSharingActive;
  }, [isTabSharingActive]);

  // System Latency dynamic simulated tick
  useEffect(() => {
    const interval = setInterval(() => {
      const pingVal = Math.floor(Math.random() * 8) + 11; // 11ms to 18ms
      setLatencyStats((prev) => ({
        ...prev,
        ping: `${pingVal}ms`
      }));
    }, 4000);
    return () => clearInterval(interval);
  }, []);

  // Sync assistant state with latency stats
  useEffect(() => {
    setLatencyStats((prev) => ({
      ...prev,
      status: voiceLinkStatus === 'connected' ? 'laila_ONLINE' : 'SYS_STANDBY',
      sensors: voiceLinkStatus === 'connected' ? 'QUANTUM_LIVE' : 'LIVE'
    }));
  }, [voiceLinkStatus]);

  const acquireWakeLock = async () => {
    try {
      const nav = navigator as any;
      if (nav?.wakeLock?.request && !wakeLockRef.current && !document.hidden) {
        const lock = await nav.wakeLock.request('screen');
        wakeLockRef.current = lock;
        lock.addEventListener?.('release', () => {
          wakeLockRef.current = null;
        });
      }
    } catch {}
  };

  const startBackgroundKeepAlive = async () => {
    if (typeof window === 'undefined') return;
    keepAliveActiveRef.current = true;

    try {
      // Virtually silent MediaStream played through <audio> keeps Android/Chrome WebSockets, mic, and audio alive in background
      if (!keepAliveCtxRef.current) {
        const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
        keepAliveCtxRef.current = ctx;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const dest = ctx.createMediaStreamDestination();
        osc.frequency.value = 1;
        gain.gain.value = 0.00001;
        osc.connect(gain);
        gain.connect(dest);
        osc.start();

        const audioEl = document.createElement('audio');
        audioEl.setAttribute('playsinline', '');
        audioEl.loop = true;
        audioEl.muted = false;
        audioEl.volume = 0.01;
        audioEl.srcObject = dest.stream;
        keepAliveAudioElRef.current = audioEl;
      }

      if (keepAliveCtxRef.current.state === 'suspended') {
        await keepAliveCtxRef.current.resume().catch(() => {});
      }
      if (keepAliveAudioElRef.current && keepAliveAudioElRef.current.paused) {
        await keepAliveAudioElRef.current.play().catch(() => {});
      }
    } catch {}

    try {
      const nav = navigator as any;
      if (nav?.mediaSession) {
        if (typeof (window as any).MediaMetadata !== 'undefined') {
          nav.mediaSession.metadata = new (window as any).MediaMetadata({
            title: 'laila AI • Voice Link Active',
            artist: 'Personal Companion',
            album: 'Background Voice Mode',
          });
        }
        nav.mediaSession.playbackState = 'playing';
        nav.mediaSession.setActionHandler?.('pause', () => {
          disconnectVoiceLink();
        });
        nav.mediaSession.setActionHandler?.('stop', () => {
          disconnectVoiceLink();
        });
      }
    } catch {}

    acquireWakeLock();
  };

  const stopBackgroundKeepAlive = () => {
    keepAliveActiveRef.current = false;

    if (keepAliveAudioElRef.current) {
      try {
        keepAliveAudioElRef.current.pause();
        keepAliveAudioElRef.current.srcObject = null;
      } catch {}
      keepAliveAudioElRef.current = null;
    }

    if (keepAliveCtxRef.current) {
      try {
        keepAliveCtxRef.current.close();
      } catch {}
      keepAliveCtxRef.current = null;
    }

    if (wakeLockRef.current) {
      try {
        wakeLockRef.current.release();
      } catch {}
      wakeLockRef.current = null;
    }

    try {
      const nav = navigator as any;
      if (nav?.mediaSession) {
        nav.mediaSession.playbackState = 'none';
      }
    } catch {}
  };

  // Keep audio contexts, mic, and WebSocket alive across app/tab switches and screen backgrounding
  useEffect(() => {
    const handleVisibilityOrFocus = () => {
      if (!userWantsConnectedRef.current) return;

      if (outputAudioCtxRef.current?.state === 'suspended') {
        outputAudioCtxRef.current.resume().catch(() => {});
      }
      if (micContextRef.current?.state === 'suspended') {
        micContextRef.current.resume().catch(() => {});
      }
      if (keepAliveCtxRef.current?.state === 'suspended') {
        keepAliveCtxRef.current.resume().catch(() => {});
      }
      if (keepAliveAudioElRef.current?.paused) {
        keepAliveAudioElRef.current.play().catch(() => {});
      }

      if (!document.hidden) {
        acquireWakeLock();
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          try {
            wsRef.current.send(JSON.stringify({ type: 'ping' }));
          } catch {}
        } else if (!wsRef.current && !httpVoiceActiveRef.current) {
          reconnectCountRef.current = 0;
          connectVoiceLink();
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('pageshow', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('pageshow', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      stopBackgroundKeepAlive();
    };
  }, []);

  // --- MEMORIES AND CHAT HISTORY LOADER ---
  const fetchMemories = async () => {
    try {
      const res = await fetch('/api/memories');
      const data = await res.json();
      if (data.success) {
        setMemories(data.memories);
        setIsFirebaseConfigured(data.isFirebaseConfigured);
        if (data.storageBackend) {
          setStorageBackend(data.storageBackend);
        }
      }
    } catch (err) {
      console.error("Error fetching memories:", err);
    }
  };

  const handleAddMemory = async (text: string, category: 'fact' | 'preference') => {
    try {
      const res = await fetch('/api/memories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, category })
      });
      const data = await res.json();
      if (data.success) {
        fetchMemories();
        addSystemLog(`MEMORY // Saved memory manually: "${text}"`);
      }
    } catch (err) {
      console.error("Error saving memory:", err);
    }
  };

  const handleDeleteMemory = async (id: string) => {
    try {
      const res = await fetch(`/api/memories/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        fetchMemories();
        addSystemLog("SYSTEM // Memory deleted successfully, MAJNU.");
      }
    } catch (err) {
      console.error("Error deleting memory:", err);
    }
  };

  const loadChatHistory = async () => {
    try {
      const localSaved = safeReadStorage<MessageLog[]>(STORAGE_LOCAL_CHAT_KEY, []);
      if (localSaved.length > 0) {
        return;
      }
      const res = await fetch('/api/chat-history');
      const data = await res.json();
      if (data.success && data.history && data.history.length > 0) {
        const loadedLogs: MessageLog[] = data.history.map((h: any) => ({
          id: h.id || Math.random().toString(36).substring(7),
          role: h.role === 'user' ? 'user' : 'laila',
          text: h.content,
          timestamp: new Date(h.timestamp).toLocaleTimeString('en-US', { hour12: false }),
          mode: 'text'
        }));
        setLogs(loadedLogs);
      } else {
        addSystemLog("SYSTEM // laila neural link ready, MAJNU.");
      }
    } catch (err) {
      console.error("Error loading chat history:", err);
    }
  };

  useEffect(() => {
    fetchMemories();
    loadChatHistory();

    let batteryObj: any = null;
    let mounted = true;
    const syncBat = () => {
      if (!mounted || !batteryObj) return;
      batteryStateRef.current = {
        levelPct: Math.round((batteryObj.level ?? 1) * 100),
        charging: Boolean(batteryObj.charging),
      };
    };

    const nav = navigator as any;
    if (typeof nav?.getBattery === 'function') {
      nav
        .getBattery()
        .then((bat: any) => {
          if (!mounted) return;
          batteryObj = bat;
          syncBat();
          bat.addEventListener?.('levelchange', syncBat);
          bat.addEventListener?.('chargingchange', syncBat);
        })
        .catch(() => {});
    }

    return () => {
      mounted = false;
      if (batteryObj) {
        batteryObj.removeEventListener?.('levelchange', syncBat);
        batteryObj.removeEventListener?.('chargingchange', syncBat);
      }
    };
  }, []);

  // Push system messages to log
  const addSystemLog = (text: string) => {
    const timestamp = new Date().toLocaleTimeString('en-US', { hour12: false });
    const log: MessageLog = {
      id: Math.random().toString(36).substring(7),
      role: 'system',
      text,
      timestamp,
      mode: 'system'
    };
    setLogs((prev) => [...prev, log]);
  };

  // Keep track of opened windows to support closing them directly
  const lastOpenedWindowRef = useRef<Window | null>(null);

  const isWindowLive = (id: string): boolean => {
    const win = tabWindowsRef.current[id];
    try {
      return Boolean(win && !win.closed);
    } catch {
      return false;
    }
  };

  const buildTabInventory = (): TabInventoryItem[] => {
    const currentTabs = managedTabsRef.current;
    const currentActiveId = activeTabIdRef.current || currentTabs[0]?.id;
    return currentTabs.map((t, idx) => ({
      index: idx + 1,
      id: t.id,
      title: t.title,
      url: t.url,
      kind: t.kind,
      isActive: t.id === currentActiveId,
      windowOpen: isWindowLive(t.id),
      summary: t.summary?.slice(0, 200),
    }));
  };

  const getActiveBrowserContext = (): BrowserContextPayload => {
    const currentTabs = managedTabsRef.current;
    const active = currentTabs.find((t) => t.id === activeTabIdRef.current) || currentTabs[0];
    const now = new Date();
    let timeZone = 'Local';
    try {
      timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
    } catch {}

    return {
      title: active?.title || '',
      url: active?.url || '',
      kind: active?.kind || '',
      summary: active?.summary || '',
      content: active?.content || '',
      sources: active?.sources || [],
      allTabs: buildTabInventory(),
      recentlyClosed: recentlyClosedRef.current.slice(0, 5),
      bookmarks: bookmarksRef.current.map((b) => ({ title: b.title, url: b.url })),
      isTabSharingActive: isTabSharingActiveRef.current,
      browserInfo: {
        online: typeof navigator !== 'undefined' ? navigator.onLine : true,
        viewport: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '',
        language: typeof navigator !== 'undefined' ? navigator.language : 'en',
        localTime: now.toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        }),
        localDate: now.toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }),
        dayOfWeek: now.toLocaleDateString('en-US', { weekday: 'long' }),
        timeZone,
        batteryPct: batteryStateRef.current.levelPct,
        isCharging: batteryStateRef.current.charging,
      },
    };
  };

  const syncBrowserInventoryToLive = () => {
    if (isLiveSessionReadyRef.current && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'browser_inventory',
          inventory: getActiveBrowserContext(),
        })
      );
    }
  };

  const syncBrowserContextToLive = (tab: ManagedTab, askExplain = false) => {
    if (isLiveSessionReadyRef.current && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'context_update',
          askExplain,
          context: {
            title: tab.title,
            url: tab.url,
            kind: tab.kind,
            summary: tab.summary,
            content: tab.content,
            sources: tab.sources,
          },
        })
      );
    }
  };

  const upsertBrowserTab = (
    tabInput: Omit<ManagedTab, 'id' | 'timestamp'>,
    windowHandle?: Window | null
  ): ManagedTab => {
    const existing = tabInput.url
      ? managedTabsRef.current.find((t) => t.url === tabInput.url)
      : undefined;
    const id = existing?.id || 'tab_' + Math.random().toString(36).substring(2, 9);
    const newTab: ManagedTab = {
      ...tabInput,
      id,
      timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
    };
    if (windowHandle) {
      tabWindowsRef.current[id] = windowHandle;
      lastOpenedWindowRef.current = windowHandle;
    }
    const others = managedTabsRef.current.filter((t) => t.id !== id);
    // Drop window handles of tabs that fall off the 15-tab list so they don't leak
    others.slice(14).forEach((t) => {
      delete tabWindowsRef.current[t.id];
    });
    const updated = [newTab, ...others].slice(0, 15);
    managedTabsRef.current = updated;
    activeTabIdRef.current = id;
    setManagedTabs(updated);
    setActiveTabId(id);
    syncBrowserContextToLive(newTab, false);
    return newTab;
  };

  const handleCloseTab = (id: string) => {
    const win = tabWindowsRef.current[id];
    if (win) {
      try {
        win.close();
      } catch {
        // Ignore cross-origin window close restrictions
      }
      delete tabWindowsRef.current[id];
    }
    const closingTab = managedTabsRef.current.find((t) => t.id === id);
    if (closingTab && closingTab.url) {
      const nextClosed = [{ title: closingTab.title, url: closingTab.url, kind: closingTab.kind }, ...recentlyClosedRef.current].slice(0, 10);
      recentlyClosedRef.current = nextClosed;
      setRecentlyClosed(nextClosed);
    }
    const filtered = managedTabsRef.current.filter((t) => t.id !== id);
    managedTabsRef.current = filtered;
    setManagedTabs(filtered);
    if (activeTabIdRef.current === id) {
      const nextActive = filtered[0]?.id || null;
      activeTabIdRef.current = nextActive;
      setActiveTabId(nextActive);
    }
    syncBrowserInventoryToLive();
  };

  const handleCloseAllTabs = () => {
    (Object.values(tabWindowsRef.current) as Array<Window | null>).forEach((win) => {
      if (win) {
        try {
          win.close();
        } catch {}
      }
    });
    const closedItems = managedTabsRef.current
      .filter((t) => Boolean(t.url))
      .map((t) => ({ title: t.title, url: t.url, kind: t.kind }));
    if (closedItems.length > 0) {
      const nextClosed = [...closedItems, ...recentlyClosedRef.current].slice(0, 10);
      recentlyClosedRef.current = nextClosed;
      setRecentlyClosed(nextClosed);
    }
    tabWindowsRef.current = {};
    lastOpenedWindowRef.current = null;
    managedTabsRef.current = [];
    activeTabIdRef.current = null;
    setManagedTabs([]);
    setActiveTabId(null);
    syncBrowserInventoryToLive();
    addSystemLog('BROWSER_CTRL // All managed browser tabs closed.');
  };

  const tryDirectOpen = (rawUrl: string): Window | null => {
    const resolved = resolveSmartUrl(rawUrl);
    if (!resolved) return null;
    try {
      const win = window.open(resolved, '_blank');
      if (win && !win.closed) {
        try {
          win.opener = null;
        } catch {
          // Ignore cross-origin opener restrictions
        }
        return win;
      }
      return null;
    } catch {
      return null;
    }
  };

  const handleOpenExternalTab = (
    rawUrl: string,
    title?: string,
    kind: ManagedTab['kind'] = 'custom'
  ): Window | null => {
    const safeUrl = resolveSmartUrl(rawUrl);
    if (!safeUrl) return null;
    try {
      const parsed = new URL(safeUrl);
      const openedWin = tryDirectOpen(safeUrl);
      upsertBrowserTab(
        {
          title: title || parsed.hostname,
          url: safeUrl,
          kind,
        },
        openedWin
      );
      if (!openedWin) {
        setRedirectConfig({
          isOpen: true,
          toolName: 'open_url',
          args: { url: safeUrl, title: title || parsed.hostname },
          functionCallId: '',
        });
      } else {
        addSystemLog(`QUANTUM_LINK // Direct opened: ${safeUrl}`);
      }
      return openedWin;
    } catch {
      return null;
    }
  };

  const handleFocusOrReopenTab = (tab: ManagedTab): boolean => {
    activeTabIdRef.current = tab.id;
    setActiveTabId(tab.id);
    syncBrowserContextToLive(tab, false);
    const existingWin = tabWindowsRef.current[tab.id];
    if (existingWin && !existingWin.closed) {
      try {
        existingWin.focus();
        addSystemLog(`BROWSER_CTRL // Focused live window: ${tab.title}`);
        return true;
      } catch {}
    }
    if (!tab.url) return false;
    const directWin = tryDirectOpen(tab.url);
    if (directWin) {
      tabWindowsRef.current[tab.id] = directWin;
      lastOpenedWindowRef.current = directWin;
      addSystemLog(`BROWSER_CTRL // Re-opened tab window: ${tab.title}`);
      return true;
    }
    setRedirectConfig({
      isOpen: true,
      toolName: 'open_url',
      args: { url: tab.url, title: tab.title },
      functionCallId: '',
    });
    return false;
  };

  const handleReloadTab = async (tab: ManagedTab) => {
    if (!tab.url) return;
    const existingWin = tabWindowsRef.current[tab.id];
    if (existingWin && !existingWin.closed) {
      try {
        existingWin.location.href = tab.url;
        existingWin.focus();
      } catch {}
    } else {
      handleFocusOrReopenTab(tab);
    }
    if (tab.kind === 'webpage') {
      await handleReadUrl(tab.url);
    }
  };

  const handleReopenLastClosed = (): ManagedTab | null => {
    const target = recentlyClosedRef.current[0];
    if (!target) return null;
    const remainingClosed = recentlyClosedRef.current.slice(1);
    recentlyClosedRef.current = remainingClosed;
    setRecentlyClosed(remainingClosed);
    const openedWin = tryDirectOpen(target.url);
    const restored = upsertBrowserTab(
      { title: target.title, url: target.url, kind: target.kind },
      openedWin
    );
    if (!openedWin) {
      setRedirectConfig({
        isOpen: true,
        toolName: 'open_url',
        args: { url: target.url, title: target.title },
        functionCallId: '',
      });
    } else {
      addSystemLog(`BROWSER_CTRL // Reopened last closed tab: ${target.title}`);
    }
    return restored;
  };

  const handleAddBookmark = (rawUrl: string, title?: string) => {
    const safeUrl = resolveSmartUrl(rawUrl);
    if (!safeUrl) return;
    try {
      const parsed = new URL(safeUrl);
      const cleanTitle = (title || parsed.hostname.replace(/^www\./, '')).slice(0, 28);
      setBookmarks((prev) => {
        if (prev.some((b) => b.url === safeUrl)) return prev;
        return [
          {
            id: 'bm_' + Math.random().toString(36).substring(2, 8),
            title: cleanTitle,
            url: safeUrl,
            kind: 'webpage',
          },
          ...prev,
        ].slice(0, 20);
      });
      addSystemLog(`BOOKMARK // Pinned "${cleanTitle}" to Quick Launch.`);
    } catch {}
  };

  const handleDeleteBookmark = (id: string) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
  };

  const findManagedTab = (tabIndex?: number, targetName?: string): ManagedTab | undefined => {
    const currentTabs = managedTabsRef.current;
    if (currentTabs.length === 0) return undefined;
    if (typeof tabIndex === 'number' && tabIndex >= 1 && tabIndex <= currentTabs.length) {
      return currentTabs[tabIndex - 1];
    }
    const query = String(targetName || '').trim().toLowerCase();
    if (query) {
      if (query === 'first' || query === '1st') return currentTabs[0];
      if (query === 'second' || query === '2nd') return currentTabs[1];
      if (query === 'third' || query === '3rd') return currentTabs[2];
      if (query === 'last' || query === 'latest' || query === 'recent') return currentTabs[0];
      if (query === 'current' || query === 'active') {
        return currentTabs.find((t) => t.id === activeTabIdRef.current) || currentTabs[0];
      }
      const matched = currentTabs.find(
        (t) =>
          t.title.toLowerCase().includes(query) ||
          t.url.toLowerCase().includes(query) ||
          t.kind.toLowerCase().includes(query)
      );
      if (matched) return matched;
    }
    return currentTabs.find((t) => t.id === activeTabIdRef.current) || currentTabs[0];
  };

  const handleReadUrl = async (rawUrl: string) => {
    if (!rawUrl.trim()) return;
    const targetUrl = resolveSmartUrl(rawUrl) || rawUrl.trim();
    addSystemLog(`TAB_READER // Fetching and reading URL: ${targetUrl}`);
    try {
      const res = await fetch('/api/read-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl }),
      });
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || 'Could not read URL');
      upsertBrowserTab({
        title: data.title || targetUrl,
        url: data.url || targetUrl,
        kind: 'webpage',
        summary: data.explanation,
        content: data.content,
        sources: [{ title: data.title || data.url, url: data.url }],
      });
    } catch (err: any) {
      addSystemLog(`ERROR: URL read failed: ${err.message}`);
    }
  };

  const handleStopTabShare = () => {
    if (tabShareStreamRef.current) {
      tabShareStreamRef.current.getTracks().forEach((t) => t.stop());
      tabShareStreamRef.current = null;
    }
    isTabSharingActiveRef.current = false;
    setIsTabSharingActive(false);
    syncBrowserInventoryToLive();
    addSystemLog('BROWSER_CTRL // External Chrome tab/window share disconnected.');
  };

  const handleCaptureExternalTab = async (): Promise<ManagedTab | null> => {
    try {
      let stream = tabShareStreamRef.current;
      const activeTracks = stream?.getVideoTracks().filter((t) => t.readyState === 'live') || [];
      if (!stream || activeTracks.length === 0) {
        // Allow sharing either a Chrome Tab OR an entire Browser Window so laila sees tab switches too
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: false,
        });
        tabShareStreamRef.current = stream;
        isTabSharingActiveRef.current = true;
        setIsTabSharingActive(true);
        stream.getVideoTracks().forEach((track) => {
          track.onended = () => {
            tabShareStreamRef.current = null;
            isTabSharingActiveRef.current = false;
            setIsTabSharingActive(false);
            syncBrowserInventoryToLive();
          };
        });
      }

      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await video.play();

      await new Promise((r) => setTimeout(r, 150));

      const canvas = document.createElement('canvas');
      const maxWidth = 1440;
      const vw = video.videoWidth || 1280;
      const vh = video.videoHeight || 720;
      const scale = vw > maxWidth ? maxWidth / vw : 1;
      canvas.width = Math.round(vw * scale);
      canvas.height = Math.round(vh * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable for tab capture');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      const base64 = dataUrl.split(',')[1];
      video.pause();
      video.srcObject = null;

      addSystemLog('TAB_READER // Analyzing captured Chrome tab/window...');
      const res = await fetch('/api/analyze-tab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64, mimeType: 'image/jpeg' }),
      });
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || 'Failed to analyze captured tab');

      const tab = upsertBrowserTab({
        title: data.title || 'Captured Chrome Tab',
        url: '',
        kind: 'external_capture',
        summary: data.summary,
        content: data.extractedText || data.summary,
      });
      return tab;
    } catch (err: any) {
      const msg = err?.name === 'NotAllowedError'
        ? 'Screen/Tab share cancelled by user.'
        : err?.message || 'Could not capture Chrome tab';
      addSystemLog(`BROWSER_CTRL // ${msg}`);
      return null;
    }
  };

  // Auto-execute tool calls directly without manual confirmation if possible
  const executeToolCall = async (name: string, args: any, functionCallId: string) => {
    setAssistantState('processing');

    const sendLiveToolResult = (output: Record<string, any>) => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'tool_response',
            functionResponses: [{ name, response: { output }, id: functionCallId }],
          })
        );
      }
    };

    if (name === 'get_device_status') {
      const nav = navigator as any;
      if (typeof nav?.getBattery === 'function') {
        try {
          const bat = await Promise.race([
            nav.getBattery(),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 200)),
          ]);
          if (bat && typeof bat.level === 'number') {
            batteryStateRef.current = {
              levelPct: Math.round(bat.level * 100),
              charging: Boolean(bat.charging),
            };
          }
        } catch {}
      }
      const telemetry = getActiveBrowserContext().browserInfo;
      sendLiveToolResult({
        success: true,
        localTime: telemetry?.localTime,
        localDate: telemetry?.localDate,
        dayOfWeek: telemetry?.dayOfWeek,
        timeZone: telemetry?.timeZone,
        batteryPct: telemetry?.batteryPct ?? null,
        isCharging: telemetry?.isCharging ?? null,
        online: telemetry?.online ?? true,
      });
      setAssistantState(voiceLinkStatusRef.current === 'connected' ? 'listening' : 'idle');
      return;
    }

    if (name === 'save_sweet_memory') {
      const text = args?.text || '';
      addSystemLog(`MEMORY // Saved memory about you: "${text}"`);
      fetchMemories();
      sendLiveToolResult({ success: true, saved: true });
      setAssistantState(voiceLinkStatusRef.current === 'connected' ? 'listening' : 'idle');
      return;
    }

    if (name === 'close_last_tab') {
      const targetTab = managedTabsRef.current[0];
      if (targetTab) {
        const hadLiveWin = isWindowLive(targetTab.id);
        handleCloseTab(targetTab.id);
        addSystemLog(`SYSTEM // Closed tab: ${targetTab.title}`);
        sendLiveToolResult({ success: true, closed: targetTab.title, windowClosed: hadLiveWin });
      } else if (lastOpenedWindowRef.current) {
        try {
          lastOpenedWindowRef.current.close();
          addSystemLog("SYSTEM // Last opened tab closed successfully!");
          sendLiveToolResult({ success: true, action: 'closed' });
        } catch (err) {
          console.error("Error closing last window:", err);
          addSystemLog("SYSTEM // Browser security blocked closing the tab.");
          sendLiveToolResult({ success: false, error: 'Browser security blocked closing the tab.' });
        }
        lastOpenedWindowRef.current = null;
      } else {
        addSystemLog("SYSTEM // Abhi koi open tab nahi mila jise close karun.");
        sendLiveToolResult({ success: false, error: 'No tracked open tab found to close.' });
      }

      setAssistantState(voiceLinkStatusRef.current === 'connected' ? 'listening' : 'idle');
      return;
    }

    if (name === 'browser_control') {
      const action = String(args?.action || '').toLowerCase();
      const tabIndex = typeof args?.tab_index === 'number' ? args.tab_index : undefined;
      const targetName = typeof args?.target_name === 'string' ? args.target_name : undefined;

      if (action === 'open_browser_hub') {
        sendLiveToolResult({ success: true, tabs: buildTabInventory() });
      } else if (action === 'list_tabs' || action === 'get_browser_status') {
        const inv = getActiveBrowserContext();
        addSystemLog(
          `BROWSER_CTRL // Tracked tabs (${inv.allTabs?.length || 0}): ${
            inv.allTabs && inv.allTabs.length > 0
              ? inv.allTabs.map((t) => `${t.index}. ${t.title}`).join(', ')
              : 'None'
          }`
        );
        sendLiveToolResult({
          success: true,
          ...inv,
        });
      } else if (action === 'focus_tab') {
        const target = findManagedTab(tabIndex, targetName);
        if (target) {
          const focused = handleFocusOrReopenTab(target);
          sendLiveToolResult({
            success: true,
            focused: target.title,
            url: target.url,
            windowFocusedOrOpened: focused,
            summary: target.summary || target.url,
          });
        } else {
          sendLiveToolResult({ success: false, error: 'Matching tab not found in managed tabs.' });
        }
      } else if (action === 'close_tab') {
        const target = findManagedTab(tabIndex, targetName);
        if (target) {
          const hadLiveWin = isWindowLive(target.id);
          handleCloseTab(target.id);
          addSystemLog(`BROWSER_CTRL // Closed tab: ${target.title}`);
          sendLiveToolResult({
            success: true,
            closed: target.title,
            windowWasLive: hadLiveWin,
            remainingTabs: managedTabsRef.current.filter((t) => t.id !== target.id).map((t) => t.title),
          });
        } else {
          sendLiveToolResult({ success: false, error: 'Matching tab not found.' });
        }
      } else if (action === 'close_last_tab') {
        const target = managedTabsRef.current[0];
        if (target) {
          handleCloseTab(target.id);
          sendLiveToolResult({ success: true, closed: target.title });
        } else {
          sendLiveToolResult({ success: false, error: 'No managed tab open.' });
        }
      } else if (action === 'close_all_tabs') {
        handleCloseAllTabs();
        sendLiveToolResult({ success: true, closedAll: true });
      } else if (action === 'reopen_last_tab') {
        const restored = handleReopenLastClosed();
        if (restored) {
          sendLiveToolResult({ success: true, reopened: restored.title, url: restored.url });
        } else {
          sendLiveToolResult({ success: false, error: 'No recently closed tab available to reopen.' });
        }
      } else if (action === 'reload_tab') {
        const target = findManagedTab(tabIndex, targetName);
        if (target) {
          handleReloadTab(target);
          sendLiveToolResult({ success: true, reloaded: target.title, url: target.url });
        } else {
          sendLiveToolResult({ success: false, error: 'Matching tab not found to reload.' });
        }
      } else if (action === 'save_bookmark') {
        const bmUrl = args?.url || getActiveBrowserContext().url;
        if (bmUrl) {
          handleAddBookmark(bmUrl, args?.title);
          sendLiveToolResult({ success: true, bookmarked: bmUrl });
        } else {
          sendLiveToolResult({ success: false, error: 'No URL specified or active to bookmark.' });
        }
      } else if (action === 'stop_tab_share') {
        handleStopTabShare();
        sendLiveToolResult({ success: true, stoppedShare: true });
      } else if (action === 'capture_external_tab') {
        handleCaptureExternalTab().then((tab) => {
          if (tab) {
            sendLiveToolResult({
              success: true,
              title: tab.title,
              summary: tab.summary,
              extractedText: tab.content?.slice(0, 2500),
            });
          } else {
            sendLiveToolResult({ success: false, error: 'External tab capture was cancelled or failed.' });
          }
          setAssistantState(voiceLinkStatusRef.current === 'connected' ? 'listening' : 'idle');
        });
        return;
      } else {
        sendLiveToolResult({ success: true });
      }

      setAssistantState(voiceLinkStatusRef.current === 'connected' ? 'listening' : 'idle');
      return;
    }

    // Resolve outbound URL
    let url = '#';
    let tabTitle = 'External Tab';
    let tabKind: ManagedTab['kind'] = 'custom';
    if (args) {
      if (name === 'open_youtube') {
        const query = args.search_query || '';
        url = query
          ? `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`
          : 'https://www.youtube.com';
        tabTitle = query ? `YouTube: ${query}` : 'YouTube';
        tabKind = 'youtube';
      } else if (name === 'open_spotify') {
        const query = args.track_name || '';
        url = query
          ? `https://open.spotify.com/search/${encodeURIComponent(query)}`
          : 'https://open.spotify.com';
        tabTitle = query ? `Spotify: ${query}` : 'Spotify';
        tabKind = 'spotify';
      } else if (name === 'send_whatsapp') {
        const phone = args.phone_number || '';
        const text = args.message || '';
        url = phone
          ? `https://api.whatsapp.com/send?phone=${encodeURIComponent(phone)}&text=${encodeURIComponent(text)}`
          : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
        tabTitle = `WhatsApp: ${phone || 'Message'}`;
        tabKind = 'whatsapp';
      } else if (name === 'google_search') {
        const query = args.query || '';
        url = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
        tabTitle = `Google: ${query}`;
        tabKind = 'search';
      } else if (name === 'open_url') {
        const resolved = resolveSmartUrl(String(args.url || ''));
        if (resolved) {
          url = resolved;
          try {
            tabTitle = args.title || new URL(resolved).hostname.replace(/^www\./, '');
          } catch {
            tabTitle = args.title || 'Web Tab';
          }
          tabKind = 'webpage';
        }
      }
    }

    if (url !== '#') {
      const directWin = tryDirectOpen(url);
      upsertBrowserTab({ title: tabTitle, url, kind: tabKind }, directWin);

      if (directWin) {
        addSystemLog(`QUANTUM_LINK // Direct opened: ${url}`);
        sendLiveToolResult({ success: true, opened_directly: true, url, title: tabTitle });
      } else {
        addSystemLog(`QUANTUM_LINK // Auto-popup blocked by browser; tap [ OPEN LINK NOW ]: ${url}`);
        sendLiveToolResult({ success: true, url_ready: url, awaiting_user_click: true });
        setRedirectConfig({
          isOpen: true,
          toolName: name,
          args: { ...args, url },
          functionCallId
        });
      }
      setAssistantState(voiceLinkStatusRef.current === 'connected' ? 'listening' : 'idle');
    } else {
      sendLiveToolResult({ success: false, error: 'Invalid URL or unsupported action' });
      setAssistantState(voiceLinkStatusRef.current === 'connected' ? 'listening' : 'idle');
    }
  };

  // Convert Float32 input Array to PCM16 Int16 binary buffer
  const floatToPCM16 = (float32Array: Float32Array): ArrayBuffer => {
    const buffer = new ArrayBuffer(float32Array.length * 2);
    const view = new DataView(buffer);
    for (let i = 0; i < float32Array.length; i++) {
      let s = Math.max(-1, Math.min(1, float32Array[i]));
      // Convert float to 16-bit signed integer
      const val = s < 0 ? s * 0x8000 : s * 0x7FFF;
      view.setInt16(i * 2, val, true); // Little endian
    }
    return buffer;
  };

  // Base64 encoding utility
  const arrayBufferToBase64 = (buffer: ArrayBuffer): string => {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
  };

  const ensureWarmVoiceOutput = (ctx: AudioContext): AudioNode => {
    if (voiceOutputNodeRef.current) {
      return voiceOutputNodeRef.current;
    }

    // Subtle vocal warmth EQ + gentle compression to soften synthetic digital highs
    const lowWarmth = ctx.createBiquadFilter();
    lowWarmth.type = 'lowshelf';
    lowWarmth.frequency.value = 210;
    lowWarmth.gain.value = 2.6;

    const midSoften = ctx.createBiquadFilter();
    midSoften.type = 'peaking';
    midSoften.frequency.value = 3200;
    midSoften.Q.value = 1.1;
    midSoften.gain.value = -2.4;

    const highSmooth = ctx.createBiquadFilter();
    highSmooth.type = 'highshelf';
    highSmooth.frequency.value = 6200;
    highSmooth.gain.value = -3.2;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 16;
    compressor.ratio.value = 2.8;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.18;

    lowWarmth.connect(midSoften);
    midSoften.connect(highSmooth);
    highSmooth.connect(compressor);
    compressor.connect(ctx.destination);

    voiceOutputNodeRef.current = lowWarmth;
    return lowWarmth;
  };

  // Synchronized sequential playback of model voice audio (24000Hz mono PCM or WAV)
  const playAudioChunk = (base64Data: string) => {
    if (isMutedRef.current) return;

    audioPlayChainRef.current = audioPlayChainRef.current
      .then(async () => {
        if (isMutedRef.current) return;

        if (!outputAudioCtxRef.current) {
          outputAudioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({
            sampleRate: 24000
          });
          voiceOutputNodeRef.current = null;
        }

        const ctx = outputAudioCtxRef.current;
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }

        const binaryString = window.atob(base64Data);
        const len = binaryString.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }

        let audioBuffer: AudioBuffer;
        const isWav =
          bytes.length > 44 &&
          bytes[0] === 0x52 && // R
          bytes[1] === 0x49 && // I
          bytes[2] === 0x46 && // F
          bytes[3] === 0x46;   // F

        if (isWav) {
          try {
            audioBuffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
          } catch {
            const pcmBytes = bytes.slice(44);
            const alignedLen = pcmBytes.byteLength - (pcmBytes.byteLength % 2);
            const int16Samples = new Int16Array(pcmBytes.buffer, pcmBytes.byteOffset, alignedLen / 2);
            const float32Samples = new Float32Array(int16Samples.length);
            for (let i = 0; i < int16Samples.length; i++) {
              float32Samples[i] = int16Samples[i] / 32768.0;
            }
            audioBuffer = ctx.createBuffer(1, float32Samples.length, 24000);
            audioBuffer.copyToChannel(float32Samples, 0);
          }
        } else {
          const alignedLen = bytes.byteLength - (bytes.byteLength % 2);
          const int16Samples = new Int16Array(bytes.buffer, 0, alignedLen / 2);
          const float32Samples = new Float32Array(int16Samples.length);

          for (let i = 0; i < int16Samples.length; i++) {
            float32Samples[i] = int16Samples[i] / 32768.0;
          }

          audioBuffer = ctx.createBuffer(1, float32Samples.length, 24000);
          audioBuffer.copyToChannel(float32Samples, 0);
        }

        const sourceNode = ctx.createBufferSource();
        sourceNode.buffer = audioBuffer;
        const outputDest = ensureWarmVoiceOutput(ctx);
        sourceNode.connect(outputDest);

        // Audio Scheduling logic (prevents overlaps/jitter)
        const currentTime = ctx.currentTime;
        if (nextStartTimeRef.current < currentTime) {
          nextStartTimeRef.current = currentTime;
        }

        sourceNode.start(nextStartTimeRef.current);
        nextStartTimeRef.current += audioBuffer.duration;

        // Retain source ref so we can stop it if user interrupts
        audioQueueRef.current.push(sourceNode);
        sourceNode.onended = () => {
          audioQueueRef.current = audioQueueRef.current.filter((n) => n !== sourceNode);
        };

        islailaSpeakingRef.current = true;
        setAssistantState('speaking');
        if (speakingTimeoutRef.current) {
          clearTimeout(speakingTimeoutRef.current);
        }

        const remainingMs = Math.max(0, (nextStartTimeRef.current - ctx.currentTime) * 1000);
        speakingTimeoutRef.current = setTimeout(() => {
          islailaSpeakingRef.current = false;
          setAssistantState(voiceLinkStatusRef.current === 'connected' ? 'listening' : 'idle');
        }, remainingMs + 250);
      })
      .catch((err) => {
        console.warn('Audio chunk playback error:', err);
      });
  };

  // Immediately stop all scheduled audio playback on interruption
  const stopAllAudio = () => {
    audioPlayChainRef.current = Promise.resolve();
    audioQueueRef.current.forEach((src) => {
      try {
        src.stop();
      } catch (_) {}
    });
    audioQueueRef.current = [];
    nextStartTimeRef.current = 0;
    islailaSpeakingRef.current = false;
    if (speakingTimeoutRef.current) {
      clearTimeout(speakingTimeoutRef.current);
      speakingTimeoutRef.current = null;
    }
  };

  // HTTP Voice Relay fallback for serverless deployments (e.g., Vercel)
  const stopHttpVoiceRelay = () => {
    httpVoiceActiveRef.current = false;
    if (httpVadRafRef.current !== null) {
      window.clearTimeout(httpVadRafRef.current);
      httpVadRafRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch (_) {}
    }
    mediaRecorderRef.current = null;
    isHttpProcessingRef.current = false;
  };

  // ---- Camera: lets laila see the user (frames go to Gemini only while the camera is ON) ----
  const stopCamera = () => {
    isCameraOnRef.current = false;
    cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraStreamRef.current = null;
    if (cameraVideoRef.current) cameraVideoRef.current.srcObject = null;
    setIsCameraOn(false);
  };

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      addSystemLog('ERROR: Is browser mein camera support nahi hai (HTTPS zaroori hai).');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      if (cameraStreamRef.current) {
        // A concurrent start (e.g. React StrictMode double mount) already won; drop this duplicate
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      cameraStreamRef.current = stream;
      isCameraOnRef.current = true;
      setIsCameraOn(true);
      // If the user unplugs the camera / revokes permission, reflect it in the UI
      stream.getVideoTracks()[0]?.addEventListener('ended', () => stopCamera());
      addSystemLog('CAMERA // Camera ON — laila ab tumhe dekh sakti hai.');
    } catch (err: any) {
      const denied = err?.name === 'NotAllowedError' || err?.name === 'SecurityError';
      addSystemLog(
        denied
          ? 'ERROR: Camera permission deny ho gayi. Browser ke address bar mein camera allow karo.'
          : 'ERROR: Camera start nahi hua: ' + (err?.message || err?.name || 'unknown')
      );
    }
  };

  const handleToggleCamera = () => {
    if (isCameraOnRef.current) {
      stopCamera();
      addSystemLog('CAMERA // Camera OFF.');
    } else {
      startCamera();
    }
  };

  // Grab one JPEG frame (base64, no data: prefix) from the live camera, or null if unavailable
  const captureCameraFrame = (maxWidth = 512): string | null => {
    const video = cameraVideoRef.current;
    if (!isCameraOnRef.current || !video || video.readyState < 2 || !video.videoWidth) return null;
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const w = Math.round(video.videoWidth * scale);
    const h = Math.round(video.videoHeight * scale);
    const canvas = cameraCanvasRef.current || (cameraCanvasRef.current = document.createElement('canvas'));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.6);
    return dataUrl.split(',')[1] || null;
  };

  // Attach the stream to the preview <video> once it exists
  useEffect(() => {
    if (isCameraOn && cameraVideoRef.current && cameraStreamRef.current) {
      cameraVideoRef.current.srcObject = cameraStreamRef.current;
      cameraVideoRef.current.play().catch(() => {});
    }
  }, [isCameraOn]);

  // Live voice: stream ~1 frame per 1.5s to the server while camera + live session are active
  useEffect(() => {
    if (!isCameraOn) return;
    const timer = window.setInterval(() => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN || !isLiveSessionReadyRef.current) return;
      const frame = captureCameraFrame(512);
      if (frame) ws.send(JSON.stringify({ type: 'video_frame', data: frame }));
    }, 1500);
    return () => window.clearInterval(timer);
  }, [isCameraOn]);

  // No button: ask for camera permission as soon as the app opens (browser shows its own prompt)
  useEffect(() => {
    startCamera();
    return () => {
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
      isCameraOnRef.current = false;
    };
  }, []);

  const sendHttpVoiceClip = async (blob: Blob, mimeType: string) => {
    if (!httpVoiceActiveRef.current || isHttpProcessingRef.current) return;
    isHttpProcessingRef.current = true;
    setAssistantState('processing');

    try {
      const buffer = await blob.arrayBuffer();
      const base64 = arrayBufferToBase64(buffer);

      const userLog: MessageLog = {
        id: Math.random().toString(36).substring(7),
        role: 'user',
        text: '[Voice Input]',
        timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
        mode: 'voice'
      };
      setLogs((prev) => [...prev, userLog]);

      const historyPayload = logsRef.current
        .filter((l) => l.role !== 'system')
        .slice(-12)
        .map((l) => ({
          role: l.role === 'user' ? 'user' : 'model',
          content: l.text
        }));

      const res = await fetch('/api/voice-turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType,
          imageBase64: captureCameraFrame(640) || undefined,
          history: historyPayload,
          includeAudio: !isMutedRef.current,
          activeBrowserContext: getActiveBrowserContext(),
        })
      });

      const data = await res.json();
      if (data.error) throw new Error(data.error);

      if (data.browserPayloads && Array.isArray(data.browserPayloads)) {
        for (const payload of data.browserPayloads) {
          upsertBrowserTab(payload, null);
        }
      }

      if (data.reply) {
        setLogs((prev) => [
          ...prev,
          {
            id: Math.random().toString(36).substring(7),
            role: 'laila',
            text: data.reply,
            timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
            mode: 'voice',
            toolCall: data.functionCalls
              ? { name: data.functionCalls[0].name, args: data.functionCalls[0].args }
              : undefined
          }
        ]);
      }

      if (data.audio && !isMutedRef.current) {
        playAudioChunk(data.audio);
      } else {
        setAssistantState(userWantsConnectedRef.current ? 'listening' : 'idle');
      }

      if (data.functionCalls && data.functionCalls.length > 0) {
        for (const call of data.functionCalls) {
          executeToolCall(call.name, call.args, call.id || Math.random().toString(36).substring(7));
        }
      }
    } catch (err: any) {
      console.error('HTTP Voice Relay error:', err);
      addSystemLog(`ERROR: Voice relay failed: ${err.message || 'Server error'}`);
      setAssistantState(userWantsConnectedRef.current ? 'listening' : 'idle');
    } finally {
      isHttpProcessingRef.current = false;
    }
  };

  const startHttpVoiceRelay = async () => {
    try {
      stopMicCapture();
      stopHttpVoiceRelay();

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      micContextRef.current = audioCtx;
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.fftSize);
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';

      httpVoiceActiveRef.current = true;
      setVoiceLinkStatus('connected');
      setAssistantState('listening');
      startBackgroundKeepAlive();
      addSystemLog('VOICE_LINK // HTTP Voice Relay active (Serverless mode). Speak naturally, MAJNU!');

      let isRecording = false;
      let chunks: BlobPart[] = [];
      let speechStartTime = 0;
      let lastSpeechTime = 0;

      const beginUtterance = () => {
        if (!httpVoiceActiveRef.current || isRecording) return;
        const recorder = new MediaRecorder(stream, { mimeType: preferredMime });
        mediaRecorderRef.current = recorder;
        chunks = [];
        isRecording = true;
        speechStartTime = Date.now();
        lastSpeechTime = speechStartTime;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunks.push(ev.data);
          }
        };

        recorder.onstop = () => {
          isRecording = false;
          const duration = Date.now() - speechStartTime;
          if (duration >= 450 && chunks.length > 0 && httpVoiceActiveRef.current) {
            const blob = new Blob(chunks, { type: preferredMime });
            const cleanMime = preferredMime.split(';')[0];
            sendHttpVoiceClip(blob, cleanMime);
          }
          chunks = [];
        };

        recorder.start(200);
      };

      const monitorAudio = () => {
        if (!httpVoiceActiveRef.current) return;

        analyser.getByteTimeDomainData(dataArray);
        let sumSquares = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const norm = (dataArray[i] - 128) / 128;
          sumSquares += norm * norm;
        }
        const rms = Math.sqrt(sumSquares / dataArray.length);
        const now = Date.now();

        if (!islailaSpeakingRef.current && !isHttpProcessingRef.current) {
          if (rms > 0.03) {
            lastSpeechTime = now;
            if (!isRecording) {
              beginUtterance();
            }
          } else if (isRecording && (now - lastSpeechTime > 1100 || now - speechStartTime > 12000)) {
            if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
              mediaRecorderRef.current.stop();
            }
          }
        } else if (isRecording && mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }

        httpVadRafRef.current = window.setTimeout(monitorAudio, document.hidden ? 220 : 100);
      };

      httpVadRafRef.current = window.setTimeout(monitorAudio, 100);
    } catch (err: any) {
      console.error('HTTP Voice Relay mic error:', err);
      addSystemLog('ERROR: Microphone access was blocked or denied by browser.');
      disconnectVoiceLink();
    }
  };

  // Connect to the Live Voice WebSocket Bridge on the full-stack server
  const connectVoiceLink = () => {
    userWantsConnectedRef.current = true;
    if (autoReconnectTimerRef.current) {
      clearTimeout(autoReconnectTimerRef.current);
      autoReconnectTimerRef.current = null;
    }
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }

    // Pre-warm output audio context directly inside user gesture
    if (!outputAudioCtxRef.current) {
      outputAudioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({
        sampleRate: 24000
      });
      voiceOutputNodeRef.current = null;
    }
    if (outputAudioCtxRef.current.state === 'suspended') {
      outputAudioCtxRef.current.resume().catch(() => {});
    }
    startBackgroundKeepAlive();

    setVoiceLinkStatus('connecting');
    setAssistantState('processing');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const initialInfo = getActiveBrowserContext().browserInfo;
    const telemetryParams = new URLSearchParams();
    if (initialInfo?.localTime) telemetryParams.set('localTime', initialInfo.localTime);
    if (initialInfo?.localDate) telemetryParams.set('localDate', initialInfo.localDate);
    if (initialInfo?.dayOfWeek) telemetryParams.set('dayOfWeek', initialInfo.dayOfWeek);
    if (initialInfo?.timeZone) telemetryParams.set('timeZone', initialInfo.timeZone);
    if (typeof initialInfo?.batteryPct === 'number') telemetryParams.set('batteryPct', String(initialInfo.batteryPct));
    if (typeof initialInfo?.isCharging === 'boolean') telemetryParams.set('isCharging', String(initialInfo.isCharging));
    telemetryParams.set('online', String(initialInfo?.online !== false));
    const wsUrl = `${protocol}//${window.location.host}/api/ws-live?${telemetryParams.toString()}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;
    let hasWsOpened = false;

    ws.onopen = async () => {
      hasWsOpened = true;
      reconnectCountRef.current = 0;
      setVoiceLinkStatus('connected');
      setAssistantState('listening');
      addSystemLog("VOICE_LINK // Uplink successfully established with laila server.");

      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
      // Send ping every 8s to prevent proxy/idle timeouts
      pingIntervalRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 8000);

      // Start capturing and streaming microphone audio
      await startMicCapture(ws);
    };

    let currentUserLogId: string | null = null;
    let currentlailaLogId: string | null = null;

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);

        if (msg.type === 'pong') {
          return;
        }

        if (msg.type === 'status' && msg.status === 'laila_ONLINE') {
          isLiveSessionReadyRef.current = true;
          addSystemLog("laila // Core active & listening...");
          syncBrowserInventoryToLive();
        }

        if (msg.type === 'audio' && msg.data) {
          playAudioChunk(msg.data);
        }

        if (msg.type === 'user_transcript' && msg.text) {
          if (!currentUserLogId) {
            const newId = Math.random().toString(36).substring(7);
            currentUserLogId = newId;
            setLogs((prev) => [
              ...prev,
              {
                id: newId,
                role: 'user',
                text: msg.text,
                timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
                mode: 'voice'
              }
            ]);
          } else {
            setLogs((prev) =>
              prev.map((log) =>
                log.id === currentUserLogId ? { ...log, text: log.text + msg.text } : log
              )
            );
          }
        }

        if (msg.type === 'text_chunk' && msg.text) {
          // Finalize user turn bubble once laila starts replying
          currentUserLogId = null;
          // Accumulate vocal replies to the right side terminal logs in real-time
          if (!currentlailaLogId) {
            const newId = Math.random().toString(36).substring(7);
            currentlailaLogId = newId;
            setLogs((prev) => [
              ...prev,
              {
                id: newId,
                role: 'laila',
                text: msg.text,
                timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
                mode: 'voice'
              }
            ]);
          } else {
            setLogs((prev) =>
              prev.map((log) =>
                log.id === currentlailaLogId ? { ...log, text: log.text + msg.text } : log
              )
            );
          }
        }

        if (msg.type === 'turn_complete') {
          currentUserLogId = null;
          currentlailaLogId = null;
        }

        if (msg.type === 'interrupted') {
          stopAllAudio();
          currentUserLogId = null;
          currentlailaLogId = null;
          setAssistantState('listening');
          addSystemLog("SYS_SIGNAL // Vocal audio stream interrupted by user.");
        }

        if (msg.type === 'browser_data' && msg.payload) {
          upsertBrowserTab(msg.payload, null);
          addSystemLog(`BROWSER_READER // Loaded: ${msg.payload.title}`);
        }

        if (msg.type === 'open_external_tab_silent' && msg.url) {
          const directWin = tryDirectOpen(msg.url);
          if (directWin) {
            upsertBrowserTab(
              { title: msg.title || msg.url, url: msg.url, kind: msg.kind || 'search' },
              directWin
            );
            addSystemLog(`QUANTUM_LINK // Direct opened: ${msg.url}`);
          } else {
            setRedirectConfig({
              isOpen: true,
              toolName: 'open_url',
              args: { url: msg.url, title: msg.title },
              functionCallId: '',
            });
          }
        }

        if (msg.type === 'tool_call' && msg.functionCalls) {
          for (const call of msg.functionCalls) {
            executeToolCall(call.name, call.args, call.id);
          }
        }

        if (msg.type === 'error' && msg.error) {
          const errStr = String(msg.error);
          if (errStr.includes("429") || errStr.includes("RESOURCE_EXHAUSTED") || errStr.toLowerCase().includes("quota")) {
            addSystemLog("QUOTA_LIMIT // API rate/quota limit reached (429). Wait a few seconds or check Settings > Secrets for a billing-enabled API key.");
            userWantsConnectedRef.current = false;
          } else {
            addSystemLog(`ERROR: ${errStr}`);
          }
          if (errStr.includes("GEMINI_API_KEY") || errStr.includes("Failed to initialize")) {
            userWantsConnectedRef.current = false;
          }
        }
      } catch (err) {
        console.error("Error parsing WS packet:", err);
      }
    };

    ws.onclose = () => {
      if (pingIntervalRef.current) {
        clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = null;
      }
      wsRef.current = null;

      // If WebSocket couldn't open at all (e.g. Vercel serverless), fall back seamlessly to HTTP Voice Relay
      if (userWantsConnectedRef.current && !hasWsOpened) {
        addSystemLog("VOICE_LINK // Live WebSocket unavailable on host. Switching to HTTP Voice Relay...");
        startHttpVoiceRelay();
        return;
      }

      if (userWantsConnectedRef.current && reconnectCountRef.current < 3) {
        reconnectCountRef.current += 1;
        addSystemLog(`VOICE_LINK // Reconnecting voice link (${reconnectCountRef.current}/3)...`);
        setVoiceLinkStatus('connecting');
        autoReconnectTimerRef.current = setTimeout(() => {
          if (userWantsConnectedRef.current) {
            connectVoiceLink();
          }
        }, 2000);
      } else {
        if (userWantsConnectedRef.current) {
          addSystemLog("VOICE_LINK // Session standby. Press Connect to reconnect.");
          userWantsConnectedRef.current = false;
        }
        cleanupVoiceState();
      }
    };

    ws.onerror = (_err) => {
      // Suppress raw WebSocket error event object logging to avoid console clutter
      console.warn("VOICE_LINK // WebSocket link notice");
    };
  };

  const disconnectVoiceLink = () => {
    userWantsConnectedRef.current = false;
    stopHttpVoiceRelay();
    if (autoReconnectTimerRef.current) {
      clearTimeout(autoReconnectTimerRef.current);
      autoReconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      // Detach onclose: cleanupVoiceState() below already handles teardown (avoids a duplicate run)
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
    cleanupVoiceState();
  };

  const cleanupVoiceState = () => {
    isLiveSessionReadyRef.current = false;
    stopHttpVoiceRelay();
    stopBackgroundKeepAlive();
    if (pingIntervalRef.current) {
      clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
    setVoiceLinkStatus('disconnected');
    setAssistantState('idle');
    stopMicCapture();
    stopAllAudio();
    wsRef.current = null;
    addSystemLog("VOICE_LINK // Live session closed. Systems in standby.");
  };

  // Start micro capture & stream Float32 to PCM16
  const startMicCapture = async (ws: WebSocket) => {
    try {
      stopMicCapture();

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      stream.getAudioTracks().forEach((track) => {
        track.onended = () => {
          console.warn("Microphone audio track ended unexpectedly.");
          if (userWantsConnectedRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
            addSystemLog("MIC // Track ended. Re-initializing microphone...");
            startMicCapture(wsRef.current);
          }
        };
      });

      const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({
        sampleRate: 16000
      });
      micContextRef.current = inputCtx;

      if (inputCtx.state === 'suspended') {
        await inputCtx.resume();
      }

      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(2048, 1, 1);
      micProcessorRef.current = processor;

      source.connect(processor);
      processor.connect(inputCtx.destination);

      processor.onaudioprocess = (e) => {
        if (inputCtx.state === 'suspended') {
          inputCtx.resume();
        }
        const channelData = e.inputBuffer.getChannelData(0);
        const pcm16Buffer = floatToPCM16(channelData);
        const base64 = arrayBufferToBase64(pcm16Buffer);

        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'audio', data: base64 }));
        }
      };
    } catch (err: any) {
      console.error("Microphone Access Blocked or Error:", err);
      addSystemLog("ERROR: Microphone access was blocked or denied by browser security sandbox.");
      disconnectVoiceLink();
    }
  };

  const stopMicCapture = () => {
    if (micProcessorRef.current) {
      micProcessorRef.current.disconnect();
      micProcessorRef.current = null;
    }
    if (micContextRef.current) {
      try {
        micContextRef.current.close();
      } catch (_) {}
      micContextRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
    }
  };

  // Speak a text response via Gemini TTS with browser SpeechSynthesis fallback
  const speakResponseText = async (text: string, force = false) => {
    if (!text.trim()) return;
    if (!force && (isMutedRef.current || !settings.soundEnabled || !settings.autoSpeak)) return;
    if (force && isMutedRef.current) {
      setIsMuted(false);
      isMutedRef.current = false;
    }

    stopAllAudio();
    setAssistantState('speaking');
    try {
      const ttsRes = await fetch('/api/get-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text })
      });
      const ttsData = await ttsRes.json();
      if (ttsData.audio) {
        playAudioChunk(ttsData.audio);
        return;
      }
    } catch (ttsErr) {
      console.warn("Server TTS unavailable, using browser SpeechSynthesis:", ttsErr);
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const cleanSpoken = text
          .replace(/```[\s\S]*?```/g, ' ')
          .replace(/https?:\/\/\S+/g, '')
          .replace(/[*_~#>|`]/g, ' ')
          .replace(/\s{2,}/g, ' ')
          .trim();
        const utter = new SpeechSynthesisUtterance(cleanSpoken || text);
        const voices = window.speechSynthesis.getVoices() || [];
        const preferredGirlVoice =
          voices.find((v) => /swara|neerja|heera|lekha|kalpana|google हिन्दी|hindi.*female/i.test(v.name)) ||
          voices.find((v) => /hi-in|en-in/i.test(v.lang) && /female|woman|girl|google/i.test(v.name)) ||
          voices.find((v) => /hi-in/i.test(v.lang)) ||
          voices.find((v) => /female|samantha|victoria|karen|zira/i.test(v.name));
        if (preferredGirlVoice) {
          utter.voice = preferredGirlVoice;
        }
        utter.lang = preferredGirlVoice?.lang || 'hi-IN';
        utter.pitch = 1.12;
        utter.rate = 0.96;
        utter.onend = () => {
          setAssistantState(voiceLinkStatusRef.current === 'connected' ? 'listening' : 'idle');
        };
        utter.onerror = () => {
          setAssistantState('idle');
        };
        window.speechSynthesis.speak(utter);
        return;
      } catch {}
    }
    setAssistantState('idle');
  };

  // Submit text commands via keyboard input
  const submitKeyboardQuery = async (customQuery?: string) => {
    const query = (customQuery ?? inputText).trim();
    if (!query) return;

    if (customQuery === undefined) {
      setInputText('');
    }

    // Stop ongoing audio first to avoid overlap
    stopAllAudio();

    // 1. Log query
    const userLog: MessageLog = {
      id: Math.random().toString(36).substring(7),
      role: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
      mode: 'text'
    };
    setLogs((prev) => [...prev, userLog]);
    setAssistantState('processing');

    try {
      // 2. REST API call to server
      const response = await fetch('/api/get-response', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query,
          imageBase64: captureCameraFrame(640) || undefined,
          history: logsRef.current.filter((l) => l.role !== 'system').map((l) => ({
            role: l.role === 'user' ? 'user' : 'model',
            content: l.text
          })),
          activeBrowserContext: getActiveBrowserContext(),
        })
      });

      const data = await response.json();
      if (data.error) throw new Error(data.error);

      if (data.browserPayloads && Array.isArray(data.browserPayloads)) {
        for (const payload of data.browserPayloads) {
          upsertBrowserTab(payload, null);
        }
      }

      const reply = data.reply || '';

      // 3. Handle function/tool calls first: window.open() must run close to the user's click,
      //    otherwise it is popup-blocked after the (slow) TTS round trip below.
      if (data.functionCalls && data.functionCalls.length > 0) {
        for (const call of data.functionCalls) {
          executeToolCall(call.name, call.args, call.id || Math.random().toString(36).substring(7));
        }
      }

      // 4. Log Reply
      const replyLog: MessageLog = {
        id: Math.random().toString(36).substring(7),
        role: 'laila',
        text: reply,
        timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
        mode: 'text',
        toolCall: data.functionCalls ? {
          name: data.functionCalls[0].name,
          args: data.functionCalls[0].args
        } : undefined
      };
      if (reply || data.functionCalls) {
        setLogs((prev) => [...prev, replyLog]);
      }

      // 5. Play vocal reply if sound & autoSpeak enabled
      if (!isMutedRef.current && settings.soundEnabled && settings.autoSpeak && reply) {
        await speakResponseText(reply, false);
      } else {
        setAssistantState('idle');
      }
    } catch (err: any) {
      console.error("Keyboard transmission error:", err);
      addSystemLog(`ERROR: Delivery failed. Server returned: ${err.message || 'Unknown network state'}`);
      setAssistantState('idle');
    }
  };

  const handleKeyboardSubmit = () => submitKeyboardQuery();

  // Confirm Tool Redirect Link execution (native <a> click opens the new tab)
  const handleRedirectConfirm = (url: string) => {
    setRedirectConfig((prev) => ({ ...prev, isOpen: false }));
    setAssistantState(voiceLinkStatusRef.current === 'connected' ? 'listening' : 'idle');
    addSystemLog(`QUANTUM_LINK // Link opened in new tab: ${url}`);
  };

  // Dismiss Tool Redirect Link execution
  const handleRedirectDismiss = () => {
    setRedirectConfig((prev) => ({ ...prev, isOpen: false }));
    setAssistantState(voiceLinkStatusRef.current === 'connected' ? 'listening' : 'idle');
    addSystemLog("QUANTUM_LINK // Link panel dismissed.");
  };

  // Clear local chat & reset session state
  const handleResetSession = () => {
    stopAllAudio();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    setLogs([]);
    logsRef.current = [];
    try {
      window.localStorage.removeItem(STORAGE_LOCAL_CHAT_KEY);
    } catch {}
    // Without this the server falls back to its stored history and the "cleared" chat comes back
    fetch('/api/chat-history', { method: 'DELETE' }).catch((err) =>
      console.error('Error clearing server chat history:', err)
    );
    setInputText('');
    setAssistantState('idle');
    addSystemLog("SYSTEM_RESET // Chat history cleared. Systems clean.");
  };

  const handleToggleTheme = () => {
    const nextTheme: AppTheme =
      theme === 'ai-galaxy'
        ? 'global-earth'
        : theme === 'global-earth'
        ? 'cyber-violet'
        : 'ai-galaxy';
    setTheme(nextTheme);
    addSystemLog(
      nextTheme === 'ai-galaxy'
        ? 'THEME // Switched to AI Galaxy Girl 3D interface.'
        : nextTheme === 'global-earth'
        ? 'THEME // Switched to Global 3D Earth Cyber interface.'
        : 'THEME // Switched to Violet Cyber Core interface.'
    );
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    setSettings((prev) => ({ ...prev, soundEnabled: !nextMuted }));
    if (nextMuted) {
      stopAllAudio();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {}
      }
    }
  };

  // Toggle voice connection click directly on center core
  const handleCoreClick = () => {
    if (activeMode === 'keyboard') {
      setActiveMode('voice');
      addSystemLog("UPLINK_MODE // Switching neural interface mode to VOICE_LINK.");
      return;
    }

    if (voiceLinkStatus === 'connected') {
      disconnectVoiceLink();
    } else {
      connectVoiceLink();
    }
  };

  const isEarth = theme === 'global-earth' || theme === 'ai-galaxy';
  const isGalaxy = theme === 'ai-galaxy';

  return (
    <div
      className={`min-h-screen text-white overflow-x-hidden relative flex flex-col font-sans ${
        isEarth ? 'bg-[#020612]' : 'bg-[#03070b]'
      }`}
    >
      {/* 1. Ambient HUD & Digital Circuits */}
      <HUDOverlay
        stats={latencyStats}
        theme={theme}
        animationsEnabled={settings.animationsEnabled}
      />

      {/* 1b. Persistent Top Status Bar (Battery, Memory, System Health) */}
      <SystemDiagnostics
        assistantState={assistantState}
        logsCount={logs.length}
        theme={theme}
      />

      {/* 2. Sleek Controller Telemetry Header with Theme Switcher & Settings */}
      <ControllerHeader
        theme={theme}
        onToggleTheme={handleToggleTheme}
        isMuted={isMuted}
        onToggleMute={handleToggleMute}
        isMemoriesOpen={isMemoriesOpen}
        onToggleMemories={() => setIsMemoriesOpen(!isMemoriesOpen)}
        onReset={handleResetSession}
        latency={latencyStats.ping}
      />

      {/* Camera preview (self-view). Only visible while the camera is ON. */}
      <div
        className={`fixed bottom-4 right-4 z-40 w-28 sm:w-36 aspect-[3/4] rounded-xl overflow-hidden border border-emerald-400/50 shadow-[0_0_18px_rgba(52,211,153,0.3)] bg-black ${
          isCameraOn ? '' : 'hidden'
        }`}
      >
        <video
          ref={cameraVideoRef}
          autoPlay
          muted
          playsInline
          className="w-full h-full object-cover scale-x-[-1]"
        />
        <div className="absolute top-1.5 left-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/60 text-[9px] font-mono font-bold text-emerald-300 tracking-widest">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          CAM
        </div>
      </div>

      {/* 3. Main Stage Container */}
      <main className="flex-1 flex flex-col items-center justify-center relative px-4 py-4 md:p-6 z-10">
        <div className="flex flex-col items-center gap-4 md:gap-6 max-w-xl w-full text-center">
          {/* Status line */}
          <div
            className={`px-3 py-2 rounded-lg text-[10px] tracking-widest uppercase font-mono select-none flex items-center gap-2.5 max-w-sm border ${
              isEarth
                ? 'bg-[#040e24]/90 border-cyan-500/25 text-cyan-300'
                : 'bg-violet-950/15 border-violet-500/15 text-violet-400'
            }`}
          >
            <span>
              {voiceLinkStatus === 'connected'
                ? 'LINK_ESTABLISHED // STREAMING PCM_16'
                : isGalaxy
                ? 'AI CORE // ONLINE'
                : isEarth
                ? 'GLOBAL NETWORK // ONLINE'
                : 'AWAITING QUANTUM BRIDGE LINK'}
            </span>
          </div>

          {/* Center Core: 3D AI Galaxy Girl OR 3D Earth Globe OR Violet Cyber Core */}
          {isGalaxy ? (
            <GalaxyGirlCore
              state={assistantState}
              animationsEnabled={settings.animationsEnabled}
              onClick={handleCoreClick}
            />
          ) : theme === 'global-earth' ? (
            <EarthCore
              state={assistantState}
              animationsEnabled={settings.animationsEnabled}
              onClick={handleCoreClick}
            />
          ) : (
            <>
              <KirtiCore state={assistantState} onClick={handleCoreClick} />
              <div className="font-mono flex flex-col items-center select-none">
                <div className="text-xs tracking-[0.25em] text-violet-400/80 uppercase font-bold">
                  <span>CORE_STATE // {assistantState}</span>
                </div>
                <div className="text-[9px] text-violet-400/30 tracking-widest uppercase mt-1">
                  {activeMode === 'voice'
                    ? 'Click laila Core to establish or kill voice link'
                    : 'Switch to voice mode to establish voice link'}
                </div>
              </div>
            </>
          )}

          {/* Latest critical error only (keep voice conversation clean without on-screen transcript text) */}
          {(() => {
            const latestEntry = logs[logs.length - 1];
            const latestError =
              latestEntry &&
              latestEntry.role === 'system' &&
              (latestEntry.text.startsWith('ERROR:') || latestEntry.text.startsWith('QUOTA_LIMIT'))
                ? latestEntry.text
                : null;
            if (latestError) {
              return (
                <p className="text-xs text-pink-300/90 max-w-md leading-relaxed">
                  {latestError}
                </p>
              );
            }
            return null;
          })()}
        </div>
      </main>

      {/* 4. Memory Bank sidebar drawer */}
      <MemoryBank
        isOpen={isMemoriesOpen}
        onClose={() => setIsMemoriesOpen(false)}
        memories={memories}
        onDelete={handleDeleteMemory}
        onAdd={handleAddMemory}
        isFirebaseConfigured={isFirebaseConfigured}
        storageBackend={storageBackend}
      />

      {/* 5. Floating Bottom Command Action Inputs Panel + Keyboard Chat Interface */}
      <div className="px-3 pb-4 pt-1 md:p-6 w-full max-w-lg mx-auto relative z-30 font-mono">
        {activeMode === 'keyboard' && (
          <KeyboardChatPanel
            theme={theme}
            logs={logs}
            assistantState={assistantState}
            onSpeakText={(txt) => speakResponseText(txt, true)}
            onClearChat={handleResetSession}
          />
        )}

        <div
          className={`rounded-lg p-2 md:p-3 border ${
            isEarth
              ? 'bg-[#030a1c]/95 border-cyan-500/25 shadow-[0_0_30px_rgba(6,182,212,0.12)]'
              : 'bg-[#03070b]/85 border-violet-500/20 backdrop-blur-md shadow-[0_0_30px_rgba(139,92,246,0.06)]'
          }`}
        >
          {/* Segment Mode Toggle (Voice vs Keyboard) */}
          <div
            className={`flex gap-1.5 border-b pb-2.5 mb-2.5 ${
              isEarth ? 'border-cyan-500/20' : 'border-violet-500/15'
            }`}
          >
            <button
              id="mode-voice-btn"
              onClick={() => {
                setActiveMode('voice');
                addSystemLog('UPLINK_MODE // Switching interface uplink to VOICE_LINK.');
              }}
              className={`flex-1 py-2 px-3 rounded text-[10px] font-bold tracking-widest uppercase flex items-center justify-center gap-2 transition-all cursor-pointer ${
                activeMode === 'voice'
                  ? isEarth
                    ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-[0_0_14px_rgba(34,211,238,0.35)]'
                    : 'bg-gradient-to-r from-violet-600 to-pink-500 text-white shadow-[0_0_12px_rgba(139,92,246,0.3)]'
                  : isEarth
                  ? 'text-cyan-300/65 hover:text-cyan-200 hover:bg-blue-950/35'
                  : 'text-violet-400/60 hover:text-violet-300 hover:bg-violet-950/20'
              }`}
            >
              <Mic size={12} />
              <span>VOICE_LINK</span>
            </button>

            <button
              id="mode-keyboard-btn"
              onClick={() => {
                setActiveMode('keyboard');
                if (voiceLinkStatus !== 'disconnected') {
                  disconnectVoiceLink();
                }
                addSystemLog('UPLINK_MODE // Switching interface uplink to KEYBOARD_CMD.');
              }}
              className={`flex-1 py-2 px-3 rounded text-[10px] font-bold tracking-widest uppercase flex items-center justify-center gap-2 transition-all cursor-pointer ${
                activeMode === 'keyboard'
                  ? isEarth
                    ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-[0_0_14px_rgba(34,211,238,0.35)]'
                    : 'bg-gradient-to-r from-violet-600 to-pink-500 text-white shadow-[0_0_12px_rgba(139,92,246,0.3)]'
                  : isEarth
                  ? 'text-cyan-300/65 hover:text-cyan-200 hover:bg-blue-950/35'
                  : 'text-violet-400/60 hover:text-violet-300 hover:bg-violet-950/20'
              }`}
            >
              <MessageSquare size={12} />
              <span>KEYBOARD_CMD</span>
            </button>
          </div>

          {/* Conditional Floating Inputs Display */}
          <div className="h-11 flex items-center justify-center">
            {activeMode === 'voice' ? (
              voiceLinkStatus === 'disconnected' ? (
                <button
                  id="establish-link-btn"
                  onClick={connectVoiceLink}
                  className={`w-full h-full rounded-md font-bold tracking-widest text-xs uppercase flex items-center justify-center gap-2.5 transition-all cursor-pointer border ${
                    isEarth
                      ? 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 hover:text-white border-cyan-400/40 hover:border-cyan-300 shadow-[0_0_15px_rgba(6,182,212,0.18)]'
                      : 'bg-violet-600/15 hover:bg-violet-600/25 text-violet-300 hover:text-white border-violet-500/30 hover:border-violet-400 shadow-[inset_0_0_8px_rgba(139,92,246,0.1)] hover:shadow-[0_0_12px_rgba(139,92,246,0.2)]'
                  }`}
                >
                  <Radio size={14} className={isEarth ? 'text-cyan-300' : 'text-pink-400'} />
                  <span>[ ESTABLISH NEURAL LINK ]</span>
                </button>
              ) : (
                <button
                  id="disconnect-link-btn"
                  onClick={disconnectVoiceLink}
                  className="w-full h-full bg-pink-500/10 hover:bg-pink-500/20 text-pink-300 hover:text-pink-200 border border-pink-500/35 hover:border-pink-400 rounded-md font-bold tracking-widest text-xs uppercase flex items-center justify-center gap-2.5 transition-all cursor-pointer"
                >
                  <MicOff size={14} />
                  <span>[ TERMINATE UPLINK // ONLINE ]</span>
                </button>
              )
            ) : (
              <div className="w-full h-full flex gap-2">
                <input
                  id="cmd-input-box"
                  type="text"
                  placeholder="Ask laila AI anything..."
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleKeyboardSubmit();
                    }
                  }}
                  className={`flex-1 rounded px-3 text-xs tracking-wide font-mono focus:outline-none border ${
                    isEarth
                      ? 'bg-[#020612] border-cyan-500/30 hover:border-cyan-400/60 focus:border-cyan-300 text-cyan-100 placeholder-cyan-400/40'
                      : 'bg-[#03070b] border-violet-500/25 hover:border-violet-400/50 focus:border-violet-400 text-violet-200 placeholder-violet-500/40'
                  }`}
                />
                <button
                  id="send-cmd-btn"
                  onClick={handleKeyboardSubmit}
                  className={`px-4 text-white rounded font-bold text-xs flex items-center justify-center border cursor-pointer ${
                    isEarth
                      ? 'bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 border-cyan-400/40 shadow-[0_0_12px_rgba(34,211,238,0.25)]'
                      : 'bg-gradient-to-r from-violet-600 to-pink-500 hover:from-violet-500 hover:to-pink-400 border-violet-500/35 shadow-[0_0_12px_rgba(139,92,246,0.2)]'
                  }`}
                >
                  <Send size={13} />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 6. Intelligent Outward Browser Redirect Portal */}
      <RedirectModal
        config={redirectConfig}
        onConfirm={handleRedirectConfirm}
        onDismiss={handleRedirectDismiss}
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
