import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import { AssistantState } from '../types';

interface lailaCoreProps {
  state: AssistantState;
  onClick?: () => void;
}

const STATE_PALETTE: Record<
  AssistantState,
  { primary: string; secondary: string; glowRgb: string; badge: string }
> = {
  idle: {
    primary: '#14b8a6',
    secondary: '#ec4899',
    glowRgb: '20, 184, 166',
    badge: 'NEURAL_IDLE',
  },
  listening: {
    primary: '#8b5cf6',
    secondary: '#38bdf8',
    glowRgb: '139, 92, 246',
    badge: 'MIC_STREAMING',
  },
  processing: {
    primary: '#38bdf8',
    secondary: '#a855f7',
    glowRgb: '56, 189, 248',
    badge: 'SYNAPSE_COMPUTE',
  },
  speaking: {
    primary: '#ec4899',
    secondary: '#8b5cf6',
    glowRgb: '236, 72, 153',
    badge: 'VOICE_SYNTH',
  },
};

export default function lailaCore({ state, onClick }: lailaCoreProps) {
  const [phase, setPhase] = useState(0);
  const palette = STATE_PALETTE[state];

  // Delta-normalized 60fps continuous phase loop
  useEffect(() => {
    let animFrameId: number;
    let lastTime = performance.now();

    const updatePhase = (time: number) => {
      const dt = Math.min(0.05, (time - lastTime) / 1000);
      lastTime = time;

      let speedRadPerSec = 2.2;
      if (state === 'listening') speedRadPerSec = 5.2;
      if (state === 'processing') speedRadPerSec = 7.8;
      if (state === 'speaking') speedRadPerSec = 6.2;

      setPhase((prev) => (prev + speedRadPerSec * dt) % (Math.PI * 200));
      animFrameId = requestAnimationFrame(updatePhase);
    };

    animFrameId = requestAnimationFrame(updatePhase);
    return () => cancelAnimationFrame(animFrameId);
  }, [state]);

  // Precompute static 60 radial dial ticks for outer precision bezel
  const dialTicks = useMemo(() => {
    return Array.from({ length: 60 }, (_, i) => {
      const deg = i * 6;
      const rad = (deg * Math.PI) / 180;
      const isMajor = i % 5 === 0;
      const rOuter = 191;
      const rInner = isMajor ? 181 : 186;
      return {
        id: i,
        isMajor,
        isCardinal: i % 15 === 0,
        x1: 200 + Math.cos(rad) * rInner,
        y1: 200 + Math.sin(rad) * rInner,
        x2: 200 + Math.cos(rad) * rOuter,
        y2: 200 + Math.sin(rad) * rOuter,
      };
    });
  }, []);

  // Precompute 36 radial EQ bars around the inner glass sphere
  const eqBars = useMemo(() => {
    return Array.from({ length: 36 }, (_, i) => {
      const angle = (i / 36) * Math.PI * 2;
      return { id: i, angle };
    });
  }, []);

  // Generate responsive organic sine wave inside the glass orb
  const generateSinePath = (
    phaseOffset: number,
    width: number,
    height: number,
    closedFill = false
  ) => {
    const midY = height / 2;
    const points: string[] = [];

    let amp = 7;
    let freq = 0.045;
    let noiseFreq = 1.6;
    let noiseAmp = 0.22;

    if (state === 'listening') {
      amp = 21;
      freq = 0.085;
      noiseFreq = 2.6;
      noiseAmp = 0.42;
    } else if (state === 'processing') {
      amp = 10;
      freq = 0.16;
      noiseFreq = 3.4;
      noiseAmp = 0.2;
    } else if (state === 'speaking') {
      amp = 29;
      freq = 0.065;
      noiseFreq = 2.1;
      noiseAmp = 0.55;
    }

    for (let x = 0; x <= width; x += 3) {
      const angle = (x / width) * Math.PI * 4 * freq + phase + phaseOffset;
      const sineVal = Math.sin(angle);
      const harmonicVal = Math.cos(angle * noiseFreq) * noiseAmp;
      const distanceToCenter = Math.abs(x - width / 2) / (width / 2);
      const envelope = Math.max(0, 1 - Math.pow(distanceToCenter, 1.85));

      const y = midY + (sineVal + harmonicVal) * amp * envelope;
      points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }

    if (closedFill) {
      return `M 0,${midY} L ${points.join(' L ')} L ${width},${midY} Z`;
    }
    return `M ${points.join(' L ')}`;
  };

  const getRotationSpeed = (baseSpeed: number) => {
    if (state === 'processing') return baseSpeed * 0.35;
    if (state === 'speaking') return baseSpeed * 0.55;
    if (state === 'listening') return baseSpeed * 0.65;
    return baseSpeed;
  };

  const bracketScale =
    state === 'processing' ? 0.94 : state === 'speaking' ? 1.04 : state === 'listening' ? 1.02 : 1;

  return (
    <div className="relative flex items-center justify-center w-[340px] h-[340px] md:w-[400px] md:h-[400px] select-none">
      {/* Ambient Plasma Aura behind the entire core */}
      <motion.div
        className="absolute inset-4 rounded-full pointer-events-none blur-3xl"
        animate={{
          scale: state === 'speaking' ? [1, 1.14, 1] : state === 'listening' ? [1, 1.08, 1] : [0.96, 1.03, 0.96],
          opacity: state === 'idle' ? [0.18, 0.28, 0.18] : [0.3, 0.52, 0.3],
        }}
        transition={{ duration: state === 'speaking' ? 1.4 : 3.2, repeat: Infinity, ease: 'easeInOut' }}
        style={{
          background: `radial-gradient(circle, rgba(${palette.glowRgb}, 0.55) 0%, rgba(139, 92, 246, 0.18) 45%, transparent 72%)`,
        }}
      />

      {/* Active Pulse Shockwave Rings on Listening / Speaking */}
      {(state === 'speaking' || state === 'listening') && (
        <>
          <motion.div
            className="absolute inset-12 rounded-full pointer-events-none"
            style={{ border: `1px solid ${palette.primary}` }}
            animate={{ scale: [0.85, 1.28], opacity: [0.55, 0] }}
            transition={{ duration: state === 'speaking' ? 1.4 : 2.1, repeat: Infinity, ease: 'easeOut' }}
          />
          <motion.div
            className="absolute inset-12 rounded-full pointer-events-none"
            style={{ border: `1px solid ${palette.secondary}` }}
            animate={{ scale: [0.85, 1.28], opacity: [0.45, 0] }}
            transition={{
              duration: state === 'speaking' ? 1.4 : 2.1,
              delay: state === 'speaking' ? 0.7 : 1.05,
              repeat: Infinity,
              ease: 'easeOut',
            }}
          />
        </>
      )}

      {/* ======================================================== */}
      {/* PRECISION SVG CYBERNETIC HUD RINGS & RADIAL SPECTRUM HALO */}
      {/* ======================================================== */}
      <svg
        viewBox="0 0 400 400"
        className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
      >
        <defs>
          <linearGradient id="lailaArcGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.primary} stopOpacity="0.95" />
            <stop offset="50%" stopColor={palette.secondary} stopOpacity="0.55" />
            <stop offset="100%" stopColor={palette.primary} stopOpacity="0.1" />
          </linearGradient>
          <filter id="lailaNeonGlow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Outer Precision Degree Tick Dial */}
        <g opacity="0.75">
          {dialTicks.map((t) => (
            <line
              key={t.id}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={t.isCardinal ? palette.primary : t.isMajor ? palette.secondary : '#8b5cf6'}
              strokeOpacity={t.isCardinal ? 0.85 : t.isMajor ? 0.45 : 0.2}
              strokeWidth={t.isCardinal ? 2 : t.isMajor ? 1.4 : 1}
              strokeLinecap="round"
            />
          ))}
        </g>

        {/* Cardinal HUD Degree Labels */}
        <g className="font-mono text-[8px]" fill={palette.primary} fillOpacity="0.55" textAnchor="middle">
          <text x="200" y="7">000°</text>
          <text x="200" y="399">180°</text>
          <text x="10" y="203">270°</text>
          <text x="390" y="203">090°</text>
        </g>

        {/* Rotating Segmented Energy Arcs (Outer) */}
        <motion.g
          style={{ transformOrigin: '200px 200px' }}
          animate={{ rotate: 360 }}
          transition={{ duration: getRotationSpeed(26), repeat: Infinity, ease: 'linear' }}
          filter="url(#lailaNeonGlow)"
        >
          <circle
            cx="200"
            cy="200"
            r="171"
            fill="none"
            stroke="url(#lailaArcGrad)"
            strokeWidth="2.5"
            strokeDasharray="72 38 18 44 96 52"
            strokeLinecap="round"
          />
          {/* Orbiting Quantum Node 1 */}
          <circle cx="371" cy="200" r="3.5" fill={palette.primary} />
          <circle cx="29" cy="200" r="2.5" fill={palette.secondary} />
        </motion.g>

        {/* Counter-Rotating Scanner Ring (Mid) */}
        <motion.g
          style={{ transformOrigin: '200px 200px' }}
          animate={{ rotate: -360 }}
          transition={{ duration: getRotationSpeed(18), repeat: Infinity, ease: 'linear' }}
        >
          <circle
            cx="200"
            cy="200"
            r="153"
            fill="none"
            stroke={palette.secondary}
            strokeOpacity="0.35"
            strokeWidth="1.5"
            strokeDasharray="6 10 36 14"
          />
          <circle
            cx="200"
            cy="200"
            r="146"
            fill="none"
            stroke={palette.primary}
            strokeOpacity="0.22"
            strokeWidth="1"
            strokeDasharray="2 6"
          />
          {/* Orbiting Quantum Node 2 */}
          <circle cx="200" cy="47" r="3" fill={palette.secondary} filter="url(#lailaNeonGlow)" />
        </motion.g>

        {/* 4 Lock-On Reticle Brackets hugging the inner core */}
        <motion.g
          style={{ transformOrigin: '200px 200px' }}
          animate={{
            rotate: state === 'processing' ? [0, 90, 180, 270, 360] : [0, 360],
            scale: bracketScale,
          }}
          transition={{
            rotate: { duration: getRotationSpeed(42), repeat: Infinity, ease: 'linear' },
            scale: { duration: 0.45, ease: 'easeOut' },
          }}
        >
          {[0, 90, 180, 270].map((rot) => (
            <path
              key={rot}
              d="M 155,70 A 136,136 0 0,1 245,70"
              fill="none"
              stroke={palette.primary}
              strokeOpacity="0.6"
              strokeWidth="2.2"
              strokeLinecap="round"
              transform={`rotate(${rot} 200 200)`}
            />
          ))}
        </motion.g>

        {/* 36-Bar Dynamic Radial Neural Spectrum Halo */}
        <g filter="url(#lailaNeonGlow)">
          {eqBars.map((bar, idx) => {
            const waveA = Math.sin(phase * 1.4 + idx * 0.55);
            const waveB = Math.cos(phase * 2.1 - idx * 0.35);
            const baseLen =
              state === 'speaking'
                ? 18
                : state === 'listening'
                ? 14
                : state === 'processing'
                ? 12
                : 6;
            const dynamicLen =
              baseLen * (0.45 + 0.55 * Math.abs(waveA * 0.65 + waveB * 0.35));
            const rStart = 104;
            const rEnd = rStart + 3 + dynamicLen;

            const x1 = 200 + Math.cos(bar.angle) * rStart;
            const y1 = 200 + Math.sin(bar.angle) * rStart;
            const x2 = 200 + Math.cos(bar.angle) * rEnd;
            const y2 = 200 + Math.sin(bar.angle) * rEnd;

            return (
              <line
                key={bar.id}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={idx % 2 === 0 ? palette.primary : palette.secondary}
                strokeOpacity={state === 'idle' ? 0.55 : 0.85}
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            );
          })}
        </g>
      </svg>

      {/* ======================================================== */}
      {/* CENTRAL HOLOGRAPHIC GLASSMORPHIC CORE ORB (BUTTON)        */}
      {/* ======================================================== */}
      {/* Rotating Conic Rim Light directly hugging the glass orb */}
      <motion.div
        className="absolute inset-[24.2%] rounded-full pointer-events-none opacity-85"
        animate={{ rotate: 360 }}
        transition={{ duration: getRotationSpeed(7), repeat: Infinity, ease: 'linear' }}
        style={{
          background: `conic-gradient(from 0deg, ${palette.primary}, transparent 35%, ${palette.secondary} 55%, transparent 85%, ${palette.primary})`,
          filter: 'blur(1.5px)',
        }}
      />

      <motion.button
        id="laila-core-button"
        onClick={onClick}
        whileHover={{ scale: 1.035 }}
        whileTap={{ scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 320, damping: 22 }}
        className="absolute inset-[25%] rounded-full flex flex-col items-center justify-center cursor-pointer overflow-hidden z-10 select-none group"
        style={{
          background:
            'radial-gradient(circle at 32% 28%, rgba(30, 41, 59, 0.72) 0%, rgba(7, 11, 22, 0.92) 58%, rgba(3, 7, 11, 0.98) 100%)',
          backdropFilter: 'blur(18px)',
          WebkitBackdropFilter: 'blur(18px)',
          border: `1px solid rgba(${palette.glowRgb}, 0.42)`,
          boxShadow: `
            0 0 38px rgba(${palette.glowRgb}, 0.28),
            inset 0 0 28px rgba(${palette.glowRgb}, 0.16),
            inset 0 2px 10px rgba(255, 255, 255, 0.12)
          `,
        }}
      >
        {/* Subtle Internal Micro-Grid Texture */}
        <div
          className="absolute inset-0 opacity-20 pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(rgba(167, 139, 250, 0.45) 1px, transparent 1px)',
            backgroundSize: '12px 12px',
          }}
        />

        {/* Core Volumetric Glow */}
        <div
          className="absolute inset-0 opacity-35 group-hover:opacity-55 transition-opacity duration-500 rounded-full blur-xl pointer-events-none"
          style={{
            background: `radial-gradient(circle, rgba(${palette.glowRgb}, 0.65) 0%, transparent 68%)`,
          }}
        />

        {/* Top Specular Glass Crescent Highlight */}
        <div
          className="absolute -top-6 left-4 right-4 h-16 rounded-full pointer-events-none opacity-35"
          style={{
            background:
              'linear-gradient(180deg, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0) 100%)',
          }}
        />

        {/* Triple-Layer Holographic Voice Waveform */}
        <div className="absolute inset-x-2 h-24 top-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none">
          <svg width="200" height="100" viewBox="0 0 200 100" className="w-full h-full">
            <defs>
              <linearGradient id="waveFillGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor={palette.primary} stopOpacity="0.28" />
                <stop offset="100%" stopColor={palette.secondary} stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {/* Filled Aurora Wave */}
            <path d={generateSinePath(0, 200, 100, true)} fill="url(#waveFillGrad)" />
            {/* Primary Solid Neon Wave */}
            <path
              d={generateSinePath(0, 200, 100)}
              fill="none"
              stroke={palette.primary}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Secondary Counter-Harmonic Wave */}
            <path
              d={generateSinePath(Math.PI * 0.75, 200, 100)}
              fill="none"
              stroke={palette.secondary}
              strokeWidth="1.4"
              strokeDasharray="4 2"
              className="opacity-70"
            />
          </svg>
        </div>

        {/* Center Typography & Micro State Pill */}
        <div className="z-10 flex flex-col items-center gap-1">
          <span
            className="text-2xl md:text-3xl font-sans font-bold tracking-[0.32em] uppercase select-none transition-all duration-300 ml-[0.32em]"
            style={{
              color: '#ffffff',
              textShadow: `0 0 14px rgba(${palette.glowRgb}, 0.95), 0 0 28px rgba(${palette.glowRgb}, 0.45)`,
            }}
          >
            laila
          </span>

          <div className="w-12 h-[1px] bg-gradient-to-r from-transparent via-white/50 to-transparent" />

          <span className="text-[7px] md:text-[8px] font-mono tracking-[0.22em] text-violet-300/60 uppercase font-semibold select-none group-hover:text-violet-200/90 transition-colors">
            CREATED BY MAJNU
          </span>

          <span
            className="mt-0.5 text-[7px] font-mono tracking-[0.2em] uppercase font-bold opacity-85"
            style={{ color: palette.primary }}
          >
            {palette.badge}
          </span>
        </div>

        {/* Vertical Optical Scanner Beam */}
        <motion.div
          className="absolute inset-x-0 h-[2px] pointer-events-none"
          style={{
            background: `linear-gradient(90deg, transparent, ${palette.primary}88, #ffffffaa, ${palette.secondary}88, transparent)`,
          }}
          animate={{ top: ['5%', '95%', '5%'] }}
          transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
        />
      </motion.button>
    </div>
  );
}
