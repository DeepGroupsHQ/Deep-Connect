import React, { useState } from 'react';
import { Box, Gamepad2, Globe2 } from 'lucide-react';
import { ThreeStudioScene } from './spatial/ThreeStudioScene.tsx';
import { SignalPulseGame } from './spatial/SignalPulseGame.tsx';
import { GenieWorldsView } from './spatial/GenieWorldsView.tsx';

type SpatialMode = 'three' | 'game' | 'worlds';

export const SpatialLabView: React.FC<{ playerName: string }> = ({ playerName }) => {
  const [mode, setMode] = useState<SpatialMode>('three');

  return (
    <div className="h-full flex flex-col bg-[#09090B] overflow-hidden">
      <div className="px-4 py-2.5 bg-[#111115] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          {[
            { id: 'three' as const, label: '3D Studio (Three.js)', icon: Box },
            { id: 'game' as const, label: 'Signal Defense Game', icon: Gamepad2 },
            { id: 'worlds' as const, label: 'Playable Worlds (Genie 4)', icon: Globe2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#4338CA] text-white'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        {mode === 'three' && <ThreeStudioScene />}
        {mode === 'game' && <SignalPulseGame playerName={playerName} />}
        {mode === 'worlds' && <GenieWorldsView />}
      </div>
    </div>
  );
};
