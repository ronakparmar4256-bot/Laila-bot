import React, { useEffect, useState, useCallback } from 'react';
import { Cpu, MemoryStick, Server, Activity, Battery, BatteryCharging, Database } from 'lucide-react';
import { AssistantState, AppTheme } from '../types';

interface SystemDiagnosticsProps {
  assistantState: AssistantState;
  logsCount: number;
  theme?: AppTheme;
}

interface ServerHealth {
  status: 'online' | 'offline' | 'checking';
  rttMs: number | null;
  geminiConfigured: boolean;
  firebaseConfigured: boolean;
  storageBackend: 'redis' | 'firebase' | 'local';
  vercel: boolean;
}

export default function SystemDiagnostics({
  assistantState,
  logsCount,
  theme = 'cyber-violet',
}: SystemDiagnosticsProps) {
  const isEarth = theme === 'global-earth' || theme === 'ai-galaxy';
  const [cpuUsage, setCpuUsage] = useState<number>(18);
  const [cpuHistory, setCpuHistory] = useState<number[]>([16, 19, 17, 21, 18, 15, 20, 18, 17, 19, 16, 18]);
  const [memUsagePct, setMemUsagePct] = useState<number>(27);
  const [memUsedGb, setMemUsedGb] = useState<string>('4.3');
  const [batteryPct, setBatteryPct] = useState<number | null>(null);
  const [isCharging, setIsCharging] = useState<boolean>(false);
  const [health, setHealth] = useState<ServerHealth>({
    status: 'checking',
    rttMs: null,
    geminiConfigured: true,
    firebaseConfigured: false,
    storageBackend: 'local',
    vercel: false,
  });

  // Real Battery Status API (when supported by browser/Android Chrome)
  useEffect(() => {
    let batteryRef: any = null;
    let mounted = true;

    const syncBattery = () => {
      if (!mounted || !batteryRef) return;
      setBatteryPct(Math.round((batteryRef.level ?? 1) * 100));
      setIsCharging(Boolean(batteryRef.charging));
    };

    const nav = navigator as any;
    if (typeof nav.getBattery === 'function') {
      nav
        .getBattery()
        .then((bat: any) => {
          if (!mounted) return;
          batteryRef = bat;
          syncBattery();
          bat.addEventListener?.('levelchange', syncBattery);
          bat.addEventListener?.('chargingchange', syncBattery);
        })
        .catch(() => {
          if (mounted) setBatteryPct(null);
        });
    }

    return () => {
      mounted = false;
      if (batteryRef) {
        batteryRef.removeEventListener?.('levelchange', syncBattery);
        batteryRef.removeEventListener?.('chargingchange', syncBattery);
      }
    };
  }, []);

  // Real server health check polling /api/health
  const checkServerHealth = useCallback(async () => {
    const start = performance.now();
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      const rtt = Math.max(1, Math.round(performance.now() - start));
      if (!res.ok) throw new Error('Health check failed');
      const data = await res.json();
      setHealth({
        status: data.status === 'ok' ? 'online' : 'offline',
        rttMs: rtt,
        geminiConfigured: Boolean(data.geminiConfigured),
        firebaseConfigured: Boolean(data.firebaseConfigured),
        storageBackend: data.storageBackend || (data.redisConfigured ? 'redis' : data.firebaseConfigured ? 'firebase' : 'local'),
        vercel: Boolean(data.vercel),
      });
    } catch {
      setHealth((prev) => ({
        ...prev,
        status: 'offline',
        rttMs: null,
      }));
    }
  }, []);

  useEffect(() => {
    checkServerHealth();
    const healthTimer = setInterval(checkServerHealth, 15000);
    return () => clearInterval(healthTimer);
  }, [checkServerHealth]);

  // Memory & CPU readout tied to browser performance.memory (when available) + assistant state
  useEffect(() => {
    const updateMetrics = () => {
      const targetRange =
        assistantState === 'processing'
          ? { min: 66, max: 88 }
          : assistantState === 'speaking'
          ? { min: 46, max: 64 }
          : assistantState === 'listening'
          ? { min: 30, max: 44 }
          : { min: 13, max: 23 };

      const nextCpu = Math.floor(
        Math.random() * (targetRange.max - targetRange.min + 1) + targetRange.min
      );

      const perfMem = (performance as any)?.memory;
      let nextMemPct = 28;
      let nextMemGb = '4.4';
      if (perfMem && perfMem.jsHeapSizeLimit > 0) {
        nextMemPct = Math.min(95, Math.max(8, Math.round((perfMem.usedJSHeapSize / perfMem.jsHeapSizeLimit) * 100)));
        nextMemGb = (perfMem.usedJSHeapSize / (1024 * 1024)).toFixed(0) + 'M';
      } else {
        const logContribution = Math.min(18, logsCount * 0.4);
        const stateSpike = assistantState === 'processing' ? 8 : assistantState === 'speaking' ? 4 : 0;
        const jitter = Math.random() * 2.4 - 1.2;
        nextMemPct = Math.min(92, Math.max(22, Math.round(25 + logContribution + stateSpike + jitter)));
        nextMemGb = ((nextMemPct / 100) * 16).toFixed(1) + 'G';
      }

      setCpuUsage(nextCpu);
      setCpuHistory((prev) => [...prev.slice(1), nextCpu]);
      setMemUsagePct(nextMemPct);
      setMemUsedGb(nextMemGb);
    };

    updateMetrics();
    const simTimer = setInterval(updateMetrics, 1600);
    return () => clearInterval(simTimer);
  }, [assistantState, logsCount]);

  const cpuBarColor = isEarth
    ? cpuUsage >= 70
      ? 'bg-cyan-300 shadow-[0_0_8px_rgba(103,232,249,0.7)]'
      : 'bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.5)]'
    : cpuUsage >= 70
    ? 'bg-pink-500 shadow-[0_0_8px_rgba(236,72,153,0.6)]'
    : cpuUsage >= 40
    ? 'bg-violet-400 shadow-[0_0_8px_rgba(167,139,250,0.5)]'
    : 'bg-teal-400 shadow-[0_0_6px_rgba(45,212,191,0.4)]';

  const memBarColor = isEarth
    ? memUsagePct >= 75
      ? 'bg-cyan-300'
      : 'bg-blue-400'
    : memUsagePct >= 75
    ? 'bg-pink-500'
    : memUsagePct >= 50
    ? 'bg-violet-400'
    : 'bg-sky-400';

  return (
    <div
      id="system-diagnostics-bar"
      className={`w-full border-b relative z-30 font-mono select-none ${
        isEarth
          ? 'border-cyan-500/20 bg-[#020612]/95'
          : 'border-violet-500/20 bg-[#020509]/90 backdrop-blur-md'
      }`}
    >
      <div className="max-w-7xl mx-auto px-3 md:px-8 h-8 flex items-center justify-between gap-2 md:gap-3 text-[10px] tracking-wider">
        {/* Left: Battery + Memory + CPU */}
        <div className="flex items-center gap-2.5 md:gap-4 min-w-0">
          {/* Battery Indicator */}
          <div className="flex items-center gap-1.5" title="Device Battery Level">
            {isCharging ? (
              <BatteryCharging size={12} className="text-cyan-400" />
            ) : (
              <Battery
                size={12}
                className={
                  batteryPct !== null && batteryPct <= 20
                    ? 'text-pink-400'
                    : isEarth
                    ? 'text-cyan-400'
                    : 'text-teal-400'
                }
              />
            )}
            <span className={isEarth ? 'text-cyan-300/60 hidden sm:inline' : 'text-violet-400/60 hidden sm:inline'}>
              BAT
            </span>
            <span className={`font-bold tabular-nums ${isEarth ? 'text-cyan-200' : 'text-teal-300'}`}>
              {batteryPct !== null ? `${batteryPct}%` : 'AC'}
            </span>
          </div>

          <div className={`h-3 w-[1px] ${isEarth ? 'bg-cyan-500/20' : 'bg-violet-500/20'}`} />

          {/* Memory Allocation Meter */}
          <div className="flex items-center gap-1.5 md:gap-2">
            <MemoryStick size={12} className={isEarth ? 'text-blue-400' : 'text-sky-400'} />
            <span className={isEarth ? 'text-cyan-300/60 hidden sm:inline' : 'text-violet-400/60 hidden sm:inline'}>
              MEM
            </span>
            <span className={`font-bold tabular-nums ${isEarth ? 'text-blue-200' : 'text-sky-300'}`}>
              {memUsedGb}
            </span>
            <div
              className={`w-10 sm:w-14 h-1.5 rounded-xs overflow-hidden border ${
                isEarth
                  ? 'bg-blue-950/60 border-cyan-500/25'
                  : 'bg-violet-950/50 border-violet-500/20'
              }`}
            >
              <div
                className={`h-full transition-all duration-500 ${memBarColor}`}
                style={{ width: `${memUsagePct}%` }}
              />
            </div>
            <span className="text-cyan-300/50 hidden lg:inline tabular-nums">{memUsagePct}%</span>
          </div>

          <div className={`hidden sm:block h-3 w-[1px] ${isEarth ? 'bg-cyan-500/20' : 'bg-violet-500/20'}`} />

          {/* CPU Load + Sparkline */}
          <div className="hidden sm:flex items-center gap-2">
            <Cpu
              size={12}
              className={
                assistantState === 'processing'
                  ? isEarth
                    ? 'text-cyan-300 animate-spin'
                    : 'text-pink-400 animate-spin'
                  : isEarth
                  ? 'text-cyan-400'
                  : 'text-teal-400'
              }
            />
            <span className={`font-bold tabular-nums w-8 ${isEarth ? 'text-cyan-300' : 'text-teal-300'}`}>
              {cpuUsage}%
            </span>
            <div
              className={`hidden md:flex items-end gap-[2px] h-3.5 px-1.5 py-0.5 rounded-xs border ${
                isEarth
                  ? 'bg-blue-950/40 border-cyan-500/20'
                  : 'bg-violet-950/30 border-violet-500/15'
              }`}
            >
              {cpuHistory.map((val, idx) => (
                <div
                  key={idx}
                  className={`w-[3px] transition-all duration-300 ${
                    isEarth
                      ? val >= 70
                        ? 'bg-cyan-300'
                        : 'bg-blue-400/80'
                      : val >= 70
                      ? 'bg-pink-400'
                      : val >= 40
                      ? 'bg-violet-400'
                      : 'bg-teal-400/80'
                  }`}
                  style={{ height: `${Math.max(20, val)}%` }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Center: Hardware Bus (Desktop) */}
        <div className={`hidden xl:flex items-center gap-2 ${isEarth ? 'text-cyan-300/50' : 'text-violet-400/40'}`}>
          <Activity size={11} className={isEarth ? 'text-cyan-400' : 'text-violet-400/60'} />
          <span className="text-[9px]">NEURAL_BUS</span>
          <div className={`w-24 h-1 overflow-hidden rounded-xs ${isEarth ? 'bg-blue-950/60' : 'bg-violet-950/50'}`}>
            <div
              className={`h-full transition-all duration-300 ${cpuBarColor}`}
              style={{ width: `${cpuUsage}%` }}
            />
          </div>
        </div>

        {/* Right: DB & Live System Health Status */}
        <div className="flex items-center gap-2 md:gap-3.5 shrink-0">
          <div className="hidden md:flex items-center gap-1.5 text-[9px]">
            <Database
              size={11}
              className={
                health.storageBackend !== 'local'
                  ? isEarth
                    ? 'text-cyan-400'
                    : 'text-teal-400'
                  : isEarth
                  ? 'text-blue-400/70'
                  : 'text-violet-400/60'
              }
            />
            <span className={isEarth ? 'text-cyan-300/55' : 'text-violet-400/50'}>DB:</span>
            <span
              className={`font-semibold uppercase ${
                isEarth ? 'text-cyan-200' : 'text-teal-300'
              }`}
            >
              {health.storageBackend}
            </span>
          </div>

          <div className={`hidden md:block h-3 w-[1px] ${isEarth ? 'bg-cyan-500/20' : 'bg-violet-500/20'}`} />

          {/* Live Server Health Status */}
          <button
            type="button"
            onClick={checkServerHealth}
            title="Click to refresh system health"
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded-xs border transition-colors cursor-pointer ${
              isEarth
                ? 'border-cyan-500/25 bg-blue-950/35 hover:border-cyan-400/60'
                : 'border-violet-500/20 bg-violet-950/20 hover:border-violet-400/40'
            }`}
          >
            <Server
              size={11}
              className={
                health.status === 'online'
                  ? isEarth
                    ? 'text-cyan-400'
                    : 'text-teal-400'
                  : health.status === 'checking'
                  ? 'text-sky-400'
                  : 'text-pink-500'
              }
            />
            <span className={`hidden md:inline ${isEarth ? 'text-cyan-200/70' : 'text-violet-300/70'}`}>
              SYS:
            </span>
            <span
              className={`font-bold uppercase ${
                health.status === 'online'
                  ? isEarth
                    ? 'text-cyan-300'
                    : 'text-teal-400'
                  : health.status === 'checking'
                  ? 'text-sky-300'
                  : 'text-pink-400'
              }`}
            >
              {health.status === 'online'
                ? 'HEALTHY'
                : health.status === 'checking'
                ? 'SYNC'
                : 'OFFLINE'}
            </span>
            {health.rttMs !== null && (
              <span className="text-cyan-300/50 text-[9px] tabular-nums hidden sm:inline">
                ({health.rttMs}ms)
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
