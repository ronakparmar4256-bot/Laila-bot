export type AssistantState = 'idle' | 'listening' | 'processing' | 'speaking';

export type AppTheme = 'ai-galaxy' | 'global-earth' | 'cyber-violet';

export interface SystemSettings {
  soundEnabled: boolean;
  animationsEnabled: boolean;
  autoSpeak: boolean;
}

export interface MessageLog {
  id: string;
  role: 'user' | 'laila' | 'system';
  text: string;
  timestamp: string;
  mode: 'text' | 'voice' | 'system';
  toolCall?: {
    name: string;
    args: any;
  };
}

export interface RedirectConfig {
  isOpen: boolean;
  toolName: string;
  args: any;
  functionCallId: string;
}

export interface LatencyStats {
  ping: string;
  sensors: string;
  status: string;
}

export interface WebSource {
  title: string;
  url: string;
}

export interface ManagedTab {
  id: string;
  title: string;
  url: string;
  kind: 'search' | 'webpage' | 'external_capture' | 'youtube' | 'spotify' | 'whatsapp' | 'custom';
  summary?: string;
  content?: string;
  sources?: WebSource[];
  timestamp: string;
}

export interface BrowserBookmark {
  id: string;
  title: string;
  url: string;
  kind: ManagedTab['kind'];
}

export interface TabInventoryItem {
  index: number;
  id: string;
  title: string;
  url: string;
  kind: ManagedTab['kind'];
  isActive: boolean;
  windowOpen: boolean;
  summary?: string;
}

export interface BrowserContextPayload {
  title: string;
  url?: string;
  kind?: string;
  summary?: string;
  content?: string;
  sources?: WebSource[];
  allTabs?: TabInventoryItem[];
  recentlyClosed?: Array<{ title: string; url: string; kind: ManagedTab['kind'] }>;
  bookmarks?: Array<{ title: string; url: string }>;
  isTabSharingActive?: boolean;
  browserInfo?: {
    online: boolean;
    viewport: string;
    language: string;
    localTime?: string;
    localDate?: string;
    dayOfWeek?: string;
    timeZone?: string;
    batteryPct?: number | null;
    isCharging?: boolean | null;
  };
}
