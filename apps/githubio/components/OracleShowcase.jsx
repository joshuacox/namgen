'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { countSyllables, toSlug, capitalizeProperName } from 'namgen.js';
import { rollGenerator } from 'namgen.js/browser';

const ORACLE_ARCHETYPES = [
  {
    id: 'brand-arcane_cyberpunk',
    label: 'Arcane / Cyberpunk',
    short: 'Arcane',
    desc: 'Evocative dark & runic tech fusions',
    badgeClass: 'bg-purple-500/15 text-purple-300 border-purple-500/40',
  },
  {
    id: 'brand-classical_etymology',
    label: 'Classical Etymology',
    short: 'Classical',
    desc: 'Latin & Greek roots built for gravitas',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  },
  {
    id: 'brand-punchy_portmanteaus',
    label: 'Punchy Portmanteaus',
    short: 'Portmanteau',
    desc: 'Snappy high-energy concept blends',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
  },
  {
    id: 'brand-functional_minimalist',
    label: 'Functional Minimalist',
    short: 'Minimalist',
    desc: 'Direct, zero-fluff utility compounds',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
  },
  {
    id: 'brand-sovereign_neologisms',
    label: 'Sovereign Neologisms',
    short: 'Neologism',
    desc: 'Distinctive, trademarkable coinages',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  },
];

const PIPELINE_STAGES = [
  {
    step: '01',
    icon: '🧠',
    title: 'Multi-Archetype Synthesis',
    detail:
      'Generate up to 777 candidates with C++17 --oracle-pool & --blend or hybrid local Ollama / OpenAI-compatible LLMs, syllable bounds, and custom list/CSV imports.',
  },
  {
    step: '02',
    icon: '🌐',
    title: 'Live DNS, RDAP & WHOIS',
    detail:
      'Sweeps 10 TLDs (.com, .io, .dev, .org, .gg, .ai, .app, .net, .games, .xyz) straight from your machine so third-party registrars never front-run your ideas.',
  },
  {
    step: '03',
    icon: '📦',
    title: 'Dev Registries, Stores & USPTO',
    detail:
      'Checks GitHub orgs/repos, npm, PyPI, Crates.io, Homebrew, Docker Hub, Steam Store, Apple App Store, plus offline USPTO Bulk CSV trademark scans.',
  },
  {
    step: '04',
    icon: '🏆',
    title: 'Survival Ranking & AI Critique',
    detail:
      'Ranks every survivor by composite namespace clarity + phonoaesthetic score with pronunciation sigils, clean-sweep filters, and Markdown Survival Reports.',
  },
];

const SWEPT_CHANNELS = ['.com', '.io', '.dev', 'GitHub', 'npm', 'Steam', 'USPTO'];

export default function OracleShowcase() {
  const [selectedArch, setSelectedArch] = useState('all');
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState('');

  const cliCmd = 'namgen --oracle-pool --keywords "rune,vault,codex" --syllables 2-3 -c 50 --json';
  const webCmd = 'git clone https://github.com/joshuacox/namgen.git && cd namgen && pnpm install && pnpm run dev';

  const rollPool = useCallback(async (archFilter = selectedArch) => {
    setLoading(true);
    try {
      const targets =
        archFilter === 'all'
          ? ORACLE_ARCHETYPES
          : ORACLE_ARCHETYPES.filter((a) => a.id === archFilter);
      const countPerArch = archFilter === 'all' ? 2 : 10;

      const batches = await Promise.all(
        targets.map(async (arch) => {
          const names = await rollGenerator(arch.id, countPerArch, { unique: true });
          return names.map((raw) => {
            const name = capitalizeProperName(raw);
            return {
              name,
              slug: toSlug(name).replace(/-/g, ''),
              syllables: countSyllables(name),
              arch,
            };
          });
        })
      );

      setCandidates(batches.flat());
    } catch {
      setCandidates([]);
    } finally {
      setLoading(false);
    }
  }, [selectedArch]);

  useEffect(() => {
    rollPool('all');
  }, []);

  const copyValue = (key, text) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const speakName = (word) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(word);
      u.rate = 0.92;
      window.speechSynthesis.speak(u);
    } catch {}
  };

  return (
    <section
      id="oracle"
      className="relative overflow-hidden py-20 bg-gradient-to-b from-slate-950 via-slate-900/60 to-slate-950 border-b border-slate-800"
    >
      {/* Ambient glow */}
      <div className="absolute -top-24 left-1/3 w-[520px] h-[320px] bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-[440px] h-[280px] bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-14">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-xs font-bold tracking-wider uppercase bg-indigo-500/15 border border-indigo-400/40 text-indigo-300 mb-4">
            <span>🔮</span>
            <span>NEW • NAMESPACE NAMING ORACLE</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white">
            Claim Uncontested Names{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 via-cyan-300 to-emerald-400">
              Before You Ship
            </span>
          </h2>
          <p className="mt-4 text-base sm:text-lg text-slate-300 leading-relaxed">
            Built into <strong className="text-white">namgen</strong>&rsquo;s C++17 engine and local web workbench: synthesize up to{' '}
            <span className="text-emerald-400 font-semibold">777</span> candidates across 5 lexical brand archetypes and sweep live domains, package registries, app stores, and trademarks privately from your laptop—with zero registrar search tracking.
          </p>
        </div>

        {/* 4-Stage Oracle Pipeline */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-12">
          {PIPELINE_STAGES.map((stage) => (
            <div
              key={stage.step}
              className="p-5 rounded-2xl bg-slate-900/75 border border-slate-800 hover:border-indigo-500/40 transition-colors flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-2xl">{stage.icon}</span>
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-indigo-300">
                  STAGE {stage.step}
                </span>
              </div>
              <h3 className="text-base font-bold text-white">{stage.title}</h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{stage.detail}</p>
            </div>
          ))}
        </div>

        {/* Live Archetype Generator Preview Widget */}
        <div className="rounded-2xl bg-slate-900/90 border border-indigo-500/30 shadow-2xl overflow-hidden mb-10">
          <div className="px-5 py-4 bg-slate-950/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                <span>⚡</span>
                <span>Test the 5 Oracle Archetypes Live</span>
              </h3>
              <p className="text-xs text-slate-400">
                Powered live in your browser by <code className="text-emerald-400">namgen.js/browser</code>&rsquo;s 5 brand generators (<code className="text-slate-300">--brand-*</code>).
              </p>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => rollPool(selectedArch)}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs sm:text-sm font-bold shadow-lg shadow-emerald-500/20 transition-colors"
            >
              {loading ? 'Rolling Pool...' : '🎲 Roll Fresh Pool'}
            </button>
          </div>

          {/* Archetype Filter Bar */}
          <div className="px-5 py-3 bg-slate-900/70 border-b border-slate-800/80 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedArch('all');
                rollPool('all');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                selectedArch === 'all'
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              All 5 Archetypes
            </button>
            {ORACLE_ARCHETYPES.map((arch) => {
              const active = selectedArch === arch.id;
              return (
                <button
                  key={arch.id}
                  type="button"
                  title={arch.desc}
                  onClick={() => {
                    setSelectedArch(arch.id);
                    rollPool(arch.id);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-indigo-500 text-white border-indigo-400'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  {arch.label}
                </button>
              );
            })}
          </div>

          {/* Rolled Candidates Grid */}
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {candidates.map((c, idx) => (
              <div
                key={`${c.name}_${idx}`}
                className="rounded-xl bg-slate-950/90 border border-slate-800 hover:border-emerald-500/40 p-3.5 flex flex-col justify-between gap-2.5 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-1.5 mb-1.5">
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${c.arch.badgeClass}`}>
                      {c.arch.short}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {c.syllables} syl
                    </span>
                  </div>
                  <div className="text-base font-extrabold text-white tracking-tight truncate" title={c.name}>
                    {c.name}
                  </div>
                  <div className="text-[11px] font-mono text-emerald-400/90 truncate mt-0.5">
                    {c.slug}.com • @{c.slug}
                  </div>
                </div>

                {/* Swept Channels Preview */}
                <div className="flex flex-wrap gap-1">
                  {SWEPT_CHANNELS.slice(0, 4).map((ch) => (
                    <span
                      key={ch}
                      className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[9px] font-mono text-slate-400"
                    >
                      {ch}
                    </span>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 pt-1 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => copyValue(`cand_${idx}`, c.name)}
                    className="flex-1 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-[11px] font-medium text-slate-200 transition-colors"
                  >
                    {copiedKey === `cand_${idx}` ? 'Copied!' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => speakName(c.name)}
                    title="Hear pronunciation"
                    className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs text-slate-300"
                  >
                    🔊
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="px-5 py-3 bg-slate-950/80 border-t border-slate-800 text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong className="text-slate-200">Note on Static Hosting:</strong> Live DNS/RDAP/WHOIS sockets, npm/PyPI/Crates/GitHub/Steam probes, USPTO CSV scans &amp; Ollama critiques run locally when you launch <code className="text-emerald-400">apps/web</code> (<code className="text-amber-300">http://localhost:6264/oracle</code>) or the Electron desktop app.
            </span>
          </div>
        </div>

        {/* Launch Strip: CLI + Local Web Workbench + Desktop App */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          <div className="p-4 rounded-2xl bg-slate-900/75 border border-slate-800 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono uppercase tracking-wider text-emerald-400 font-bold">
                1. Pure C++17 CLI Oracle Pool
              </span>
              <button
                type="button"
                onClick={() => copyValue('cli', cliCmd)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
              >
                {copiedKey === 'cli' ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <pre className="p-3 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-slate-200 overflow-x-auto">
              <code>$ {cliCmd}</code>
            </pre>
          </div>

          <div className="p-4 rounded-2xl bg-slate-900/75 border border-slate-800 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono uppercase tracking-wider text-indigo-300 font-bold">
                2. Full Local Web Oracle &amp; Desktop App
              </span>
              <button
                type="button"
                onClick={() => copyValue('web', webCmd)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
              >
                {copiedKey === 'web' ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <pre className="p-3 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-slate-200 overflow-x-auto">
              <code>$ {webCmd}</code>
            </pre>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-400">
                Opens at <code className="text-amber-300">http://localhost:6264/oracle</code>
              </span>
              <div className="flex items-center gap-3">
                <a
                  href="https://github.com/joshuacox/namgen/releases"
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-400 hover:text-emerald-300 font-semibold"
                >
                  Download Desktop App (Releases ↗)
                </a>
                <a href="#installation" className="text-slate-300 hover:text-white underline">
                  Full Setup Guide ↓
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
