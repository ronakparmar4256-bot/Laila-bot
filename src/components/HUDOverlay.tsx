import React, { useEffect, useState, useMemo } from 'react';
import { motion } from 'motion/react';
import { Shield, Cpu, Wifi, Activity } from 'lucide-react';
import { LatencyStats, AppTheme } from '../types';

interface HUDOverlayProps {
  stats: LatencyStats;
  theme?: AppTheme;
  animationsEnabled?: boolean;
}

export default function HUDOverlay({
  stats,
  theme = 'cyber-violet',
  animationsEnabled = true,
}: HUDOverlayProps) {
  const [timeStr, setTimeStr] = useState<string>('');
  const isCyberBlue = theme === 'global-earth' || theme === 'ai-galaxy';
  const isGalaxy = theme === 'ai-galaxy';

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTimeStr(now.toLocaleTimeString('en-US', { hour12: false }));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  const particles = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        id: i,
        size: (i % 3) + 1.5,
        left: `${((i * 19) % 94) + 3}%`,
        top: `${((i * 29) % 90) + 5}%`,
        duration: 14 + (i % 7) * 3,
        delay: -(i * 1.3),
      })),
    []
  );

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
      {/* 1. Technical Grid Overlay */}
      <div
        className="absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage: isCyberBlue
            ? `
              linear-gradient(to right, #0ea5e9 1px, transparent 1px),
              linear-gradient(to bottom, #0ea5e9 1px, transparent 1px)
            `
            : `
              linear-gradient(to right, #1e293b 1px, transparent 1px),
              linear-gradient(to bottom, #1e293b 1px, transparent 1px)
            `,
          backgroundSize: '42px 42px',
        }}
      />

      {/* 2. Ambient Radial Lighting */}
      {isCyberBlue ? (
        <>
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(6,36,88,0.42)_0%,_rgba(2,6,18,0.92)_68%,_#01040c_100%)]" />
          <div className="absolute top-1/4 left-1/4 w-[420px] h-[420px] rounded-full bg-blue-600/12 blur-[130px] -translate-x-1/2 -translate-y-1/2" />
          <div className="absolute bottom-1/4 right-1/4 w-[480px] h-[480px] rounded-full bg-cyan-500/10 blur-[140px] translate-x-1/2 translate-y-1/2" />

          {/* Digital Circuit SVG Traces */}
          <svg
            viewBox="0 0 1440 900"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full opacity-35"
          >
            <g fill="none" stroke="#06b6d4" strokeWidth="1" strokeOpacity="0.35">
              <path d="M0,180 L140,180 L190,230 L320,230" />
              <path d="M0,690 L180,690 L230,640 L370,640" />
              <path d="M1440,210 L1270,210 L1220,260 L1090,260" />
              <path d="M1440,710 L1250,710 L1200,660 L1060,660" />
              <path d="M260,0 L260,95 L310,145" />
              <path d="M1180,0 L1180,105 L1130,155" />
            </g>
            <g fill="#22d3ee" fillOpacity="0.65">
              <circle cx="320" cy="230" r="3" />
              <circle cx="370" cy="640" r="3" />
              <circle cx="1090" cy="260" r="3" />
              <circle cx="1060" cy="660" r="3" />
              <circle cx="310" cy="145" r="2.5" />
              <circle cx="1130" cy="155" r="2.5" />
            </g>
          </svg>
        </>
      ) : (
        <>
          <div className="absolute top-1/4 left-1/4 w-[400px] h-[400px] rounded-full bg-violet-600/10 blur-[120px] -translate-x-1/2 -translate-y-1/2" />
          <div className="absolute bottom-1/4 right-1/4 w-[500px] h-[500px] rounded-full bg-pink-500/10 blur-[150px] translate-x-1/2 translate-y-1/2" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full bg-violet-500/[0.04] blur-[160px]" />
        </>
      )}

      {/* 3. Drifting Micro-Particles */}
      {animationsEnabled &&
        particles.map((p) => (
          <motion.div
            key={p.id}
            className={`absolute rounded-full ${
              isCyberBlue
                ? 'bg-cyan-400/50 shadow-[0_0_8px_rgba(34,211,238,0.65)]'
                : 'bg-violet-400/40 shadow-[0_0_8px_rgba(139,92,246,0.5)]'
            }`}
            style={{
              width: p.size,
              height: p.size,
              left: p.left,
              top: p.top,
            }}
            animate={{
              y: ['0px', '-90px', '0px'],
              x: ['0px', '45px', '0px'],
              opacity: [0.15, 0.75, 0.15],
            }}
            transition={{
              duration: p.duration,
              delay: p.delay,
              repeat: Infinity,
              ease: 'linear',
            }}
          />
        ))}

      {/* 4. HUD Corner Brackets */}
      <div
        className={`absolute top-4 left-4 w-8 h-8 border-t-2 border-l-2 ${
          isCyberBlue ? 'border-cyan-400/40' : 'border-violet-500/30'
        }`}
      >
        <div
          className={`absolute top-0 left-0 w-2 h-2 ${
            isCyberBlue ? 'bg-cyan-400/80' : 'bg-violet-400/70'
          }`}
        />
      </div>
      <div
        className={`absolute top-4 right-4 w-8 h-8 border-t-2 border-r-2 ${
          isCyberBlue ? 'border-cyan-400/40' : 'border-violet-500/30'
        }`}
      >
        <div
          className={`absolute top-0 right-0 w-2 h-2 ${
            isCyberBlue ? 'bg-cyan-400/80' : 'bg-violet-400/70'
          }`}
        />
      </div>
      <div
        className={`absolute bottom-4 left-4 w-8 h-8 border-b-2 border-l-2 ${
          isCyberBlue ? 'border-cyan-400/40' : 'border-violet-500/30'
        }`}
      >
        <div
          className={`absolute bottom-0 left-0 w-2 h-2 ${
            isCyberBlue ? 'bg-cyan-400/80' : 'bg-violet-400/70'
          }`}
        />
      </div>
      <div
        className={`absolute bottom-4 right-4 w-8 h-8 border-b-2 border-r-2 ${
          isCyberBlue ? 'border-cyan-400/40' : 'border-violet-500/30'
        }`}
      >
        <div
          className={`absolute bottom-0 right-0 w-2 h-2 ${
            isCyberBlue ? 'bg-cyan-400/80' : 'bg-violet-400/70'
          }`}
        />
      </div>

      {/* 5. Left-Side Telemetry Panel */}
      <div
        className={`absolute left-6 top-28 hidden md:flex flex-col gap-4 text-[10px] font-mono leading-relaxed tracking-wider ${
          isCyberBlue ? 'text-cyan-300/65' : 'text-violet-400/60'
        }`}
      >
        <div
          className={`flex items-center gap-2 pl-2 border-l-2 ${
            isCyberBlue ? 'border-cyan-400/60' : 'border-violet-500/50'
          }`}
        >
          <Cpu size={12} className={isCyberBlue ? 'text-cyan-400' : 'text-violet-400'} />
          <span>
            {isGalaxy
              ? 'AI_GALAXY_CORE // V4.0'
              : isCyberBlue
              ? 'laila AI // GLOBAL_3D'
              : 'laila_CORE // V3.1_LIVE'}
          </span>
        </div>
        <div
          className={`flex items-center gap-2 pl-2 border-l-2 ${
            isCyberBlue ? 'border-blue-500/60' : 'border-pink-500/50'
          }`}
        >
          <Shield size={12} className={isCyberBlue ? 'text-blue-400' : 'text-pink-400'} />
          <span>{isCyberBlue ? 'SECURITY_SHIELD // ACTIVE' : 'SECURITY_HASH // SECURE_SSL'}</span>
        </div>
        <div className="flex items-center gap-2 border-l-2 border-teal-500/50 pl-2">
          <Wifi size={12} className="text-teal-400" />
          <span>UPLINK_STATUS // {stats.status}</span>
        </div>
        <div className="flex items-center gap-2 border-l-2 border-sky-500/50 pl-2">
          <Activity size={12} className="text-sky-400" />
          <span>SENSORS // {stats.sensors}</span>
        </div>
      </div>

      {/* 6. Right-Side Telemetry Panel */}
      <div
        className={`absolute right-6 top-28 hidden lg:flex flex-col gap-3 text-[10px] font-mono tracking-widest text-right ${
          isCyberBlue ? 'text-cyan-300/65' : 'text-violet-400/60'
        }`}
      >
        <div>SYS_LATENCY // {stats.ping}</div>
        <div>{isGalaxy ? 'EVOLVE_TOGETHER // ACTIVE' : 'GLOBAL_NETWORK // ONLINE'}</div>
        <div>TIME_STAMP // {timeStr}</div>
        <div>CREATED BY MAJNU</div>
        <div className="mt-4 flex flex-col gap-1 items-end opacity-45">
          <div
            className={`w-24 h-[1px] bg-gradient-to-l to-transparent ${
              isCyberBlue ? 'from-cyan-400' : 'from-violet-500'
            }`}
          />
          <div
            className={`w-16 h-[1px] bg-gradient-to-l to-transparent ${
              isCyberBlue ? 'from-blue-500' : 'from-pink-500'
            }`}
          />
        </div>
      </div>
    </div>
  );
}
