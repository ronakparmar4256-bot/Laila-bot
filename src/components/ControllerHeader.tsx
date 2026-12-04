import React from 'react';
import {
  Volume2,
  VolumeX,
  RefreshCw,
  Radio,
  User,
  Brain,
  Aperture,
  Globe,
  Orbit,
} from 'lucide-react';
import { AppTheme } from '../types';

interface ControllerHeaderProps {
  theme: AppTheme;
  onToggleTheme: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  isMemoriesOpen: boolean;
  onToggleMemories: () => void;
  onReset: () => void;
  latency: string;
}

export default function ControllerHeader({
  theme,
  onToggleTheme,
  isMuted,
  onToggleMute,
  isMemoriesOpen,
  onToggleMemories,
  onReset,
  latency,
}: ControllerHeaderProps) {
  const isEarth = theme === 'global-earth' || theme === 'ai-galaxy';
  const isGalaxy = theme === 'ai-galaxy';

  return (
    <header
      className={`w-full border-b relative z-30 font-mono select-none ${
        isEarth
          ? 'border-cyan-500/20 bg-[#020612]/90'
          : 'border-violet-500/15 bg-[#03070b]/60 backdrop-blur-md'
      }`}
    >
      <div className="max-w-7xl mx-auto px-3 md:px-8 py-3 flex items-center justify-between gap-2">
        {/* Left Side: System Uplink Status */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative flex items-center justify-center shrink-0">
            <Radio
              size={14}
              className={isEarth ? 'text-cyan-400' : 'text-pink-500'}
            />
          </div>
          <div className="flex flex-col text-left min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold tracking-widest text-white uppercase whitespace-nowrap">
                {isGalaxy ? 'laila_NODE' : isEarth ? 'laila AI' : 'laila_NODE'}
              </span>
              <span
                className={`text-[8px] border font-bold px-1.5 py-[1px] rounded uppercase whitespace-nowrap ${
                  isEarth
                    ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
                    : 'bg-teal-500/15 border-teal-500/30 text-teal-400'
                }`}
              >
                ONLINE
              </span>
            </div>
            <span
              className={`text-[8px] tracking-wider truncate ${
                isEarth ? 'text-cyan-300/55' : 'text-violet-400/40'
              }`}
            >
              {isGalaxy
                ? 'AI GALAXY // CREATED BY majnu'
                : isEarth
                ? 'laila_NODE // GLOBAL_NETWORK'
                : 'CREATOR_SEC // majnu_UPLINK'}
            </span>
          </div>
        </div>

        {/* Middle Telemetry (Tablet/Desktop) */}
        <div
          className={`hidden md:flex items-center gap-5 text-[10px] ${
            isEarth ? 'text-cyan-300/60' : 'text-violet-400/50'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <span>
              LATENCY:{' '}
              <span className={`font-semibold ${isEarth ? 'text-cyan-200' : 'text-violet-300'}`}>
                {latency}
              </span>
            </span>
          </div>
          <div className={`h-3 w-[1px] ${isEarth ? 'bg-cyan-500/20' : 'bg-violet-500/15'}`} />
          <div className="flex items-center gap-1">
            <User size={11} className={isEarth ? 'text-cyan-400/70' : 'text-violet-400/60'} />
            <span>
              OPERATOR:{' '}
              <span className={`uppercase font-semibold ${isEarth ? 'text-cyan-200' : 'text-violet-300'}`}>
                majnu
              </span>
            </span>
          </div>
        </div>

        {/* Right Side: Interactive HUD Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Theme Switcher Button */}
          <button
            id="toggle-theme-btn"
            onClick={onToggleTheme}
            title={
              isGalaxy
                ? 'Switch to 3D Earth Global Theme'
                : theme === 'global-earth'
                ? 'Switch to Violet Cyber Core Theme'
                : 'Switch to AI Galaxy Girl Theme'
            }
            className={`px-2.5 py-2 rounded border transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              isEarth
                ? 'bg-gradient-to-r from-blue-600/30 to-cyan-500/25 border-cyan-400/50 text-cyan-200 hover:border-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                : 'bg-violet-950/20 border-violet-500/25 text-violet-300 hover:bg-violet-900/30 hover:border-violet-400'
            }`}
          >
            {isGalaxy ? (
              <Aperture size={14} className="text-cyan-300" />
            ) : theme === 'global-earth' ? (
              <Globe size={14} className="text-cyan-300" />
            ) : (
              <Orbit size={14} className="text-pink-400" />
            )}
            <span className="text-[10px] font-bold hidden sm:inline">
              {isGalaxy ? 'THEME: AI_GALAXY' : theme === 'global-earth' ? 'THEME: EARTH_3D' : 'THEME: CYBER'}
            </span>
          </button>

          {/* Memory Bank Toggle */}
          <button
            id="toggle-memories-btn"
            onClick={onToggleMemories}
            title="laila's Memory Bank"
            className={`p-2 rounded border transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              isMemoriesOpen
                ? isEarth
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-500 border-cyan-300 text-white shadow-[0_0_12px_rgba(34,211,238,0.35)]'
                  : 'bg-gradient-to-r from-violet-600 to-pink-500 border-violet-400 text-white shadow-[0_0_12px_rgba(139,92,246,0.3)]'
                : isEarth
                ? 'bg-blue-950/30 border-cyan-500/25 text-cyan-200 hover:bg-blue-900/40 hover:border-cyan-400'
                : 'bg-violet-950/15 border-violet-500/20 text-violet-300 hover:bg-violet-900/25 hover:border-violet-400'
            }`}
          >
            <Brain size={15} />
            <span className="text-[10px] font-bold hidden lg:inline">MEMORY_BANK</span>
          </button>

          {/* Mute/Unmute */}
          <button
            id="toggle-mute-btn"
            onClick={onToggleMute}
            title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
            className={`p-2 rounded border transition-all cursor-pointer shrink-0 ${
              isMuted
                ? 'bg-pink-500/15 border-pink-500/35 text-pink-400 hover:bg-pink-500/25'
                : isEarth
                ? 'bg-blue-950/30 border-cyan-500/25 text-cyan-200 hover:bg-blue-900/40 hover:border-cyan-400'
                : 'bg-violet-950/15 border-violet-500/20 text-violet-300 hover:bg-violet-900/25 hover:border-violet-400'
            }`}
          >
            {isMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>

          {/* Clear Chat / Reset */}
          <button
            id="reset-history-btn"
            onClick={onReset}
            title="Clear Chat & Reset"
            className={`p-2 rounded border transition-all cursor-pointer shrink-0 ${
              isEarth
                ? 'bg-blue-950/30 border-cyan-500/25 text-cyan-200 hover:bg-blue-900/40 hover:border-cyan-400'
                : 'bg-violet-950/15 border-violet-500/20 text-violet-300 hover:bg-violet-900/25 hover:border-violet-400'
            }`}
          >
            <RefreshCw size={15} className="hover:rotate-45 transition-transform" />
          </button>
        </div>
      </div>

      {/* Bottom Accent Line */}
      <div
        className={`absolute bottom-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent to-transparent ${
          isEarth ? 'via-cyan-400/45' : 'via-violet-500/35'
        }`}
      />
    </header>
  );
}
