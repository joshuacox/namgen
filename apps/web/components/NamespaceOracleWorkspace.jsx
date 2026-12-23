'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

const PITCH_PRESETS = [
  {
    label: 'Creature Deck-Building MOBA',
    pitch: 'A deck-building game where you collect creatures and powers and then have them battle in a tactical MOBA arena.',
    keywords: 'deck, creature, moba, rift, spell, summon, arena, brawl',
  },
  {
    label: 'Dark Fantasy TTRPG Vault',
    pitch: 'A grimdark tabletop RPG campaign manager, procedural dungeon generator, and lore codex for Dungeon Masters.',
    keywords: 'crypt, rune, sigil, dungeon, vault, lore, codex, grimoire',
  },
  {
    label: 'Developer CLI & Infrastructure SDK',
    pitch: 'An ultra-fast systems observability CLI and zero-dependency pipeline orchestrator for edge infrastructure.',
    keywords: 'trace, pipe, kernel, shard, node, mesh, pulse, fork',
  },
  {
    label: 'Indie Game Studio Brand',
    pitch: 'An independent game studio crafting tactile strategy rogues, procedural worlds, and systemic sandboxes.',
    keywords: 'forge, vex, prism, locus, spark, myth, clockwork, studio',
  },
];

const DEFAULT_ARCHETYPES = [
  { name: 'Arcane/Cyberpunk', description: 'Evocative dark/runic tech fusions (Hexgrid, Sigilcast, Neonpakt)' },
  { name: 'Classical Etymology', description: 'Latin & Greek roots (Bellumancy, Locuspact, Aegisdeck)' },
  { name: 'Punchy Portmanteaus', description: 'Fused high-energy blends (Deckbrawl, Spellclash, Summonrift)' },
  { name: 'Functional Minimalist', description: 'Direct ultra-clean compounds (Draftlane, Cardrift, Pactline)' },
  { name: 'Sovereign Neologisms', description: 'Distinctive trademarkable coinages (Vexora, Kaelith, Orvaxis)' },
];

const ALL_TLDS = ['com', 'io', 'dev', 'org', 'gg', 'ai', 'app', 'net', 'games', 'xyz'];
const ALL_REGISTRIES = ['github', 'npm', 'pypi', 'crates', 'homebrew', 'dockerhub'];

function statusBadgeClass(status) {
  if (status === 'FREE' || status === 'CLEAR') return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
  if (status === 'TAKEN' || status === 'RESERVED' || String(status).startsWith('COLLISION')) {
    return 'border-rose-500/40 bg-rose-500/15 text-rose-300';
  }
  return 'border-slate-700 bg-slate-800/80 text-slate-400';
}

function getLetterCount(rec) {
  return String(rec?.slug || rec?.name || '').replace(/[^a-zA-Z]/g, '').length;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseCsvRow(line) {
  const fields = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

function normalizeImportedRecord(raw) {
  const name = String(raw?.name || raw?.Name || '').trim();
  if (!name) return null;
  const slug = String(raw?.slug || name.toLowerCase().replace(/[^a-z0-9]/g, '')).toLowerCase();
  const rawReaction = String(raw?.reaction || raw?.Reaction || '').trim().toLowerCase();
  const reaction =
    rawReaction.includes('like') || rawReaction === '★'
      ? 'liked'
      : rawReaction.includes('pass') || rawReaction === 'dismissed'
      ? 'passed'
      : null;
  return {
    ...raw,
    name,
    slug,
    archetype: String(raw?.archetype || raw?.Archetype || 'Imported').trim(),
    score: Number.isFinite(Number(raw?.score)) ? Number(raw.score) : 0,
    syllables: Number.isFinite(Number(raw?.syllables)) ? Number(raw.syllables) : 0,
    sigil: String(raw?.sigil || '').trim(),
    tmProbability: String(raw?.tmProbability || '').trim(),
    marketSummary: String(raw?.marketSummary || '').trim(),
    recommendation: String(raw?.recommendation || '').trim(),
    reaction,
    note: String(raw?.note || raw?.Notes || raw?.rationale || '').trim(),
    dns: raw?.dns && typeof raw.dns === 'object' ? raw.dns : {},
    registries: raw?.registries && typeof raw.registries === 'object' ? raw.registries : {},
  };
}

function parseImportedOracleFile(text, filename = '') {
  const trimmed = String(text || '').trim();
  if (!trimmed) throw new Error('File is empty.');

  const isJson = filename.toLowerCase().endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[');
  if (isJson) {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      const results = parsed.map(normalizeImportedRecord).filter(Boolean);
      const tldSet = new Set();
      const regSet = new Set();
      for (const r of results) {
        Object.keys(r.dns || {}).forEach((k) => tldSet.add(k));
        Object.keys(r.registries || {}).forEach((k) => regSet.add(k));
      }
      return {
        results,
        tlds: Array.from(tldSet),
        registries: Array.from(regSet),
        conversation: [],
        runMeta: null,
      };
    }
    if (parsed && Array.isArray(parsed.results)) {
      const results = parsed.results.map(normalizeImportedRecord).filter(Boolean);
      const tldSet = new Set(Array.isArray(parsed.tlds) ? parsed.tlds : []);
      const regSet = new Set(Array.isArray(parsed.registries) ? parsed.registries : []);
      for (const r of results) {
        Object.keys(r.dns || {}).forEach((k) => tldSet.add(k));
        Object.keys(r.registries || {}).forEach((k) => regSet.add(k));
      }
      return {
        results,
        tlds: Array.from(tldSet),
        registries: Array.from(regSet),
        conversation: Array.isArray(parsed.conversation) ? parsed.conversation : [],
        runMeta: parsed,
      };
    }
    throw new Error('JSON must be an array of candidates or a saved Oracle run object with a "results" array.');
  }

  // CSV parsing (header-driven)
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) throw new Error('CSV must include a header row and at least one candidate row.');
  const headers = parseCsvRow(lines[0]).map((h) => h.trim());
  const detectedTlds = [];
  const detectedRegs = [];

  for (const h of headers) {
    if (h.startsWith('.') && h.length > 1) {
      detectedTlds.push(h.slice(1).toLowerCase());
    } else if (ALL_REGISTRIES.includes(h.toLowerCase())) {
      detectedRegs.push(h.toLowerCase());
    }
  }

  const results = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvRow(lines[i]);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = (cols[idx] ?? '').trim();
    });
    const name = row.Name || row.name || '';
    if (!name) continue;
    const dns = {};
    const registriesObj = {};
    for (const h of headers) {
      const val = row[h];
      if (!val || val === 'SKIP') continue;
      if (h.startsWith('.') && h.length > 1) {
        dns[h.slice(1).toLowerCase()] = { status: val.toUpperCase() };
      } else if (ALL_REGISTRIES.includes(h.toLowerCase())) {
        registriesObj[h.toLowerCase()] = { status: val.toUpperCase() };
      }
    }
    const rec = normalizeImportedRecord({
      rank: Number(row.Rank || row.rank) || i,
      score: Number(row.Score || row.score) || 0,
      name,
      archetype: row.Archetype || row.archetype || 'Imported',
      syllables: Number(row.Syllables || row.syllables) || 0,
      sigil: row.Sigil || row.sigil || '',
      tmProbability: row.TM_Estimate || row.tmProbability || '',
      marketSummary: row.Market_Proxy || row.marketSummary || '',
      recommendation: row.Recommendation || row.recommendation || '',
      reaction: row.Reaction || row.reaction || null,
      note: row.Notes || row.notes || row.Note || row.note || '',
      dns,
      registries: registriesObj,
    });
    if (rec) results.push(rec);
  }

  return { results, tlds: detectedTlds, registries: detectedRegs, conversation: [], runMeta: null };
}

function speakWord(word) {
  if (typeof window === 'undefined' || !window.speechSynthesis) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(word);
    u.rate = 0.92;
    window.speechSynthesis.speak(u);
  } catch {}
}

export default function NamespaceOracleWorkspace({
  settings,
  cppEngine,
  onOpenSettings,
  onSaveCodex,
  onNotify,
}) {
  const [pitch, setPitch] = useState(PITCH_PRESETS[0].pitch);
  const [keywords, setKeywords] = useState(PITCH_PRESETS[0].keywords);
  const [runTitle, setRunTitle] = useState('Creature MOBA Namespace Sweep');
  const [mode, setMode] = useState('hybrid'); // 'hybrid' | 'cpp' | 'custom'
  const [poolSize, setPoolSize] = useState(50);
  const [llmShare, setLlmShare] = useState(40);
  const [syllablePreset, setSyllablePreset] = useState('any');
  const [customText, setCustomText] = useState('Locuspact\nAegisdeck\nOrvaxis\nHexgrid\nDeckbrawl\nHearthstone');
  const [archetypes, setArchetypes] = useState(DEFAULT_ARCHETYPES);
  const [tlds, setTlds] = useState(['com', 'io', 'dev', 'org']);
  const [registries, setRegistries] = useState(['github', 'npm', 'pypi', 'crates']);
  const [marketChecks, setMarketChecks] = useState(true);
  const [githubRepoSearch, setGithubRepoSearch] = useState(false);
  const [enableAiCritique, setEnableAiCritique] = useState(true);

  // Run state
  const [running, setRunning] = useState(false);
  const [tailoring, setTailoring] = useState(false);
  const [phaseMessage, setPhaseMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [progress, setProgress] = useState({ stage: 'idle', done: 0, total: 0 });
  const [liveResults, setLiveResults] = useState([]);
  const [finalRun, setFinalRun] = useState(null);
  const [history, setHistory] = useState([]);
  const abortRef = useRef(null);
  const importInputRef = useRef(null);

  // Table filter & sort state
  const [searchQuery, setSearchQuery] = useState('');
  const [archFilter, setArchFilter] = useState('ALL');
  const [cleanSweepOnly, setCleanSweepOnly] = useState(false);
  const [comFreeOnly, setComFreeOnly] = useState(false);
  const [likedOnly, setLikedOnly] = useState(false);
  const [hidePassed, setHidePassed] = useState(false);
  const [sortBy, setSortBy] = useState('score');

  // Collaborative conversation & suggestion state
  const [collaboratorName, setCollaboratorName] = useState('Me');
  const [showCopilot, setShowCopilot] = useState(false);
  const [conversation, setConversation] = useState([]);
  const [suggestionInput, setSuggestionInput] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [chatCount, setChatCount] = useState(12);
  const [chatMaxLetters, setChatMaxLetters] = useState(0);
  const [autoBruteforce2to5, setAutoBruteforce2to5] = useState(false);
  const [bruteforceCount, setBruteforceCount] = useState(20);
  const [bruteforcePronounceable, setBruteforcePronounceable] = useState(true);
  const [conversing, setConversing] = useState(false);
  const [savingSession, setSavingSession] = useState(false);
  const [editingNoteSlug, setEditingNoteSlug] = useState(null);
  const chatScrollRef = useRef(null);

  useEffect(() => {
    refreshHistory();
  }, []);

  async function refreshHistory() {
    try {
      const res = await fetch('/api/oracle');
      const data = await res.json();
      if (Array.isArray(data.runs)) setHistory(data.runs);
    } catch {}
  }

  async function handleLoadRun(id) {
    try {
      const res = await fetch(`/api/oracle?id=${encodeURIComponent(id)}`);
      const data = await res.json();
      if (data.run) {
        setFinalRun(data.run);
        setLiveResults(data.run.results || []);
        setConversation(Array.isArray(data.run.conversation) ? data.run.conversation : []);
        onNotify?.(`Loaded Oracle run: ${data.run.title}`);
      }
    } catch (err) {
      onNotify?.(err?.message || 'Failed to load run', 'error');
    }
  }

  async function handleDeleteRun(id) {
    try {
      await fetch(`/api/oracle?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      setHistory((prev) => prev.filter((r) => r.id !== id));
      if (finalRun?.id === id) setFinalRun(null);
    } catch {}
  }

  async function handleTailorArchetypes() {
    setTailoring(true);
    try {
      const res = await fetch('/api/oracle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'tailor-archetypes', pitch }),
      });
      const data = await res.json();
      if (Array.isArray(data.archetypes) && data.archetypes.length >= 3) {
        setArchetypes(data.archetypes.map((a) => ({ name: a.name, description: a.description || '' })));
        onNotify?.(data.fallback ? 'Tailored archetypes using heuristics (Ollama offline).' : 'Tailored 5 archetypes with AI!');
      }
    } catch {
      onNotify?.('Failed to tailor archetypes', 'error');
    } finally {
      setTailoring(false);
    }
  }

  function handleCustomFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCustomText(String(reader.result || ''));
      setMode('custom');
      onNotify?.(`Loaded ${file.name} into Custom Candidate List.`);
    };
    reader.readAsText(file);
  }

  function toggleTld(tld) {
    setTlds((prev) => (prev.includes(tld) ? prev.filter((t) => t !== tld) : [...prev, tld]));
  }

  function toggleRegistry(reg) {
    setRegistries((prev) => (prev.includes(reg) ? prev.filter((r) => r !== reg) : [...prev, reg]));
  }

  async function handleLaunchRun() {
    if (running) return;
    if (tlds.length === 0 && registries.length === 0 && !marketChecks) {
      onNotify?.('Enable at least one TLD, registry, or market check.', 'error');
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setRunning(true);
    setFinalRun(null);
    setLiveResults([]);
    setNotice('');
    setProgress({ stage: 'generating', done: 0, total: poolSize });
    setPhaseMessage('Initializing Oracle sweep...');

    const [minSyllables, maxSyllables] =
      syllablePreset === 'any' ? [0, 0] : syllablePreset.split('-').map(Number);

    try {
      const res = await fetch('/api/oracle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          action: 'stream-run',
          title: runTitle,
          pitch,
          keywords,
          mode,
          customCandidatesText: customText,
          poolSize,
          llmShare,
          archetypes,
          minSyllables,
          maxSyllables,
          tlds,
          registries,
          marketChecks,
          githubRepoSearch,
          enableAiCritique,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      const recordMap = new Map();

      const handleEvent = (eventType, dataStr) => {
        let payload = {};
        try { payload = JSON.parse(dataStr); } catch { return; }

        if (eventType === 'phase') {
          setPhaseMessage(payload.message || payload.phase);
        } else if (eventType === 'notice') {
          setNotice(payload.message || '');
        } else if (eventType === 'generation_progress') {
          setProgress({ stage: 'generating', done: payload.current || 0, total: payload.target || poolSize });
        } else if (eventType === 'pool_ready') {
          if (payload.notice) setNotice(payload.notice);
          setProgress({ stage: 'stage1', done: 0, total: payload.total || poolSize });
        } else if (eventType === 'candidate_stage1') {
          setProgress({ stage: 'stage1', done: payload.completed || 0, total: payload.total || poolSize });
          if (payload.record) {
            recordMap.set(payload.record.slug, payload.record);
            setLiveResults(Array.from(recordMap.values()));
          }
        } else if (eventType === 'stage2_start') {
          setPhaseMessage(`Stage 2: Screening top ${payload.shortlistCount} survivors against Steam & App Store...`);
          setProgress({ stage: 'stage2', done: 0, total: payload.shortlistCount || 1 });
        } else if (eventType === 'candidate_stage2') {
          setProgress({ stage: 'stage2', done: payload.completed || 0, total: payload.total || 1 });
          if (payload.record) {
            recordMap.set(payload.record.slug, payload.record);
            setLiveResults(Array.from(recordMap.values()));
          }
        } else if (eventType === 'complete' && payload.run) {
          setFinalRun(payload.run);
          setLiveResults(payload.run.results || []);
          setPhaseMessage(`Sweep complete — ${payload.run.stats?.cleanSweep ?? 0} Clean-Sweep (Score 100) survivors.`);
          refreshHistory();
        } else if (eventType === 'error') {
          throw new Error(payload.message || 'Oracle stream error');
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let sep;
        while ((sep = buf.indexOf('\n\n')) !== -1) {
          const chunk = buf.slice(0, sep);
          buf = buf.slice(sep + 2);
          let ev = 'message';
          let dataLines = [];
          for (const line of chunk.split('\n')) {
            if (line.startsWith('event:')) ev = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          }
          if (dataLines.length > 0) {
            handleEvent(ev, dataLines.join('\n'));
          }
        }
      }
    } catch (err) {
      if (err?.name === 'AbortError') {
        setPhaseMessage('Oracle sweep aborted by user.');
      } else {
        onNotify?.(err?.message || 'Oracle sweep failed', 'error');
        setPhaseMessage(err?.message || 'Failed');
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  }

  function handleAbort() {
    abortRef.current?.abort();
  }

  const likedCandidates = useMemo(
    () => liveResults.filter((r) => r.reaction === 'liked'),
    [liveResults]
  );

  const passedCandidates = useMemo(
    () => liveResults.filter((r) => r.reaction === 'passed'),
    [liveResults]
  );

  function toggleReaction(slugOrName, targetReaction) {
    const key = String(slugOrName || '').toLowerCase();
    setLiveResults((prev) =>
      prev.map((item) => {
        const itemKey = String(item.slug || item.name || '').toLowerCase();
        if (itemKey !== key) return item;
        const nextReaction = item.reaction === targetReaction ? null : targetReaction;
        return { ...item, reaction: nextReaction };
      })
    );
  }

  function updateCandidateNote(slugOrName, noteText) {
    const key = String(slugOrName || '').toLowerCase();
    setLiveResults((prev) =>
      prev.map((item) => {
        const itemKey = String(item.slug || item.name || '').toLowerCase();
        if (itemKey !== key) return item;
        return { ...item, note: noteText };
      })
    );
  }

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [conversation, conversing]);

  async function handleSaveSession() {
    if (savingSession || (liveResults.length === 0 && conversation.length === 0)) return;
    setSavingSession(true);
    try {
      const res = await fetch('/api/oracle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save-session',
          id: finalRun?.id,
          title: finalRun?.title || runTitle || 'Collaborative Naming Session',
          pitch: finalRun?.pitch || pitch,
          keywords,
          archetypes,
          tlds: finalRun?.tlds || tlds,
          registries: finalRun?.registries || registries,
          results: liveResults,
          conversation,
          aiSummary: finalRun?.aiSummary || '',
          aiTopPicks: finalRun?.aiTopPicks || [],
          markdown: finalRun?.markdown || '',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (data.run) {
        setFinalRun(data.run);
        refreshHistory();
        onNotify?.(`Saved session "${data.run.title}" (${liveResults.length} candidates, ${conversation.length} messages).`);
      }
    } catch (err) {
      onNotify?.(`Failed to save session: ${err?.message || 'error'}`, 'error');
    } finally {
      setSavingSession(false);
    }
  }

  async function handleConverseOrSuggest({
    message = '',
    manualSuggestions = '',
    generateCount = chatCount,
    maxLetters = chatMaxLetters,
    focusLiked = null,
    userLabel = '',
    includeBruteforce2to5 = autoBruteforce2to5,
    bfCount = bruteforceCount,
    bfPronounceable = bruteforcePronounceable,
  } = {}) {
    if (conversing || running) return;
    const trimmedMsg = String(message || '').trim();
    const trimmedManual = String(manualSuggestions || '').trim();
    if (!trimmedMsg && !trimmedManual && generateCount <= 0 && !includeBruteforce2to5) return;

    setShowCopilot(true);
    setConversing(true);

    const activeAuthor = collaboratorName.trim() || 'Me';
    const userDisplay =
      userLabel ||
      (trimmedManual && !trimmedMsg
        ? `Added suggestion(s): ${trimmedManual}`
        : trimmedMsg);

    const userMsg = {
      id: `msg_u_${Date.now()}`,
      role: 'user',
      author: activeAuthor,
      content: userDisplay,
      candidates: [],
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...conversation, userMsg];
    setConversation(nextHistory);
    setPhaseMessage(
      trimmedManual && generateCount === 0
        ? `Checking custom suggestion(s) from ${activeAuthor}...`
        : 'Naming Co-Pilot is thinking & preparing verified candidates...'
    );

    const likedForPayload = (focusLiked || likedCandidates).map((r) => ({
      name: r.name,
      archetype: r.archetype,
      letters: getLetterCount(r),
      syllables: r.syllables,
      note: r.note || '',
    }));

    try {
      const res = await fetch('/api/oracle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'converse',
          message: trimmedMsg,
          author: activeAuthor,
          manualSuggestions: trimmedManual,
          generateCount,
          maxLetters,
          includeBruteforce2to5,
          bruteforceCount: bfCount,
          bruteforcePronounceable: bfPronounceable,
          bruteforceTld: (finalRun?.tlds || tlds)[0] || 'com',
          pitch: finalRun?.pitch || pitch,
          keywords,
          likedNames: likedForPayload,
          passedNames: passedCandidates.map((r) => r.name),
          existingNames: liveResults.map((r) => r.name),
          conversationHistory: conversation.slice(-8).map((m) => ({
            role: m.role,
            author: m.author,
            content: m.content,
          })),
          tlds: finalRun?.tlds || tlds,
          registries: finalRun?.registries || registries,
          marketChecks,
          githubRepoSearch,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let replyText = '';
      let verifiedBatch = [];

      const handleEv = (evType, dataStr) => {
        let payload = {};
        try { payload = JSON.parse(dataStr); } catch { return; }
        if (evType === 'phase') {
          setPhaseMessage(payload.message || payload.phase);
        } else if (evType === 'candidate_stage1' && payload.record) {
          setLiveResults((prev) => {
            const key = String(payload.record.slug || payload.record.name || '').toLowerCase();
            if (prev.some((r) => String(r.slug || r.name || '').toLowerCase() === key)) return prev;
            return [...prev, payload.record];
          });
        } else if (evType === 'complete') {
          replyText = payload.reply || '';
          verifiedBatch = Array.isArray(payload.verifiedResults) ? payload.verifiedResults : [];
        } else if (evType === 'error') {
          throw new Error(payload.message || 'Co-Pilot stream error');
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let sep;
        while ((sep = buf.indexOf('\n\n')) !== -1) {
          const chunk = buf.slice(0, sep);
          buf = buf.slice(sep + 2);
          let ev = 'message';
          let dataLines = [];
          for (const line of chunk.split('\n')) {
            if (line.startsWith('event:')) ev = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          }
          if (dataLines.length > 0) handleEv(ev, dataLines.join('\n'));
        }
      }

      if (verifiedBatch.length > 0) {
        setLiveResults((prev) => {
          const map = new Map();
          for (const item of prev) {
            const k = String(item.slug || item.name || '').toLowerCase();
            if (k) map.set(k, item);
          }
          for (const item of verifiedBatch) {
            const k = String(item.slug || item.name || '').toLowerCase();
            if (!k) continue;
            const existing = map.get(k);
            map.set(k, existing ? { ...existing, ...item, reaction: existing.reaction ?? item.reaction } : item);
          }
          return Array.from(map.values());
        });
      }

      const assistantMsg = {
        id: `msg_a_${Date.now()}`,
        role: 'assistant',
        author: 'Naming Co-Pilot',
        content: replyText || 'Done!',
        candidates: verifiedBatch.map((r) => ({
          name: r.name,
          slug: r.slug,
          score: r.score,
          letters: getLetterCount(r),
          comStatus: r.dns?.com?.status || 'SKIP',
        })),
        createdAt: new Date().toISOString(),
      };
      setConversation((prev) => [...prev, assistantMsg]);
      setPhaseMessage(
        verifiedBatch.length > 0
          ? `Added & verified ${verifiedBatch.length} new candidate(s).`
          : 'Co-Pilot responded.'
      );
    } catch (err) {
      onNotify?.(`Co-Pilot error: ${err?.message || 'failed'}`, 'error');
      setConversation((prev) => [
        ...prev,
        {
          id: `msg_err_${Date.now()}`,
          role: 'assistant',
          author: 'Naming Co-Pilot',
          content: `Sorry, something went wrong: ${err?.message || 'unknown error'}`,
          candidates: [],
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setConversing(false);
    }
  }

  const displayedResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = liveResults.filter((r) => {
      if (cleanSweepOnly && r.score !== 100) return false;
      if (comFreeOnly && r.dns?.com?.status !== 'FREE') return false;
      if (likedOnly && r.reaction !== 'liked') return false;
      if (hidePassed && r.reaction === 'passed') return false;
      if (archFilter !== 'ALL' && r.archetype !== archFilter) return false;
      if (q && !r.name.toLowerCase().includes(q) && !String(r.recommendation || '').toLowerCase().includes(q) && !String(r.note || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'liked') {
        const ra = a.reaction === 'liked' ? 0 : a.reaction === 'passed' ? 2 : 1;
        const rb = b.reaction === 'liked' ? 0 : b.reaction === 'passed' ? 2 : 1;
        return (ra - rb) || (b.score - a.score) || (getLetterCount(a) - getLetterCount(b));
      }
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'letters-asc') return (getLetterCount(a) - getLetterCount(b)) || (b.score - a.score) || a.name.localeCompare(b.name);
      if (sortBy === 'letters-desc') return (getLetterCount(b) - getLetterCount(a)) || (b.score - a.score) || a.name.localeCompare(b.name);
      if (sortBy === 'syllables') return (a.syllables - b.syllables) || (b.score - a.score);
      return (b.score - a.score) || (a.syllables - b.syllables) || a.name.localeCompare(b.name);
    });
  }, [liveResults, searchQuery, archFilter, cleanSweepOnly, comFreeOnly, likedOnly, hidePassed, sortBy]);

  const liveStats = useMemo(() => {
    const activeTlds = finalRun?.tlds || tlds;
    const total = liveResults.length;
    const cleanSweep = liveResults.filter((r) => r.score === 100).length;
    const comFree = liveResults.filter((r) => r.dns?.com?.status === 'FREE').length;
    const ghFree = liveResults.filter((r) => !r.registries?.github || r.registries.github.status === 'FREE').length;
    const allTldsFree = liveResults.filter((r) => activeTlds.every((t) => r.dns?.[t]?.status === 'FREE')).length;
    return { total, cleanSweep, comFree, ghFree, allTldsFree };
  }, [liveResults, finalRun, tlds]);

  const uniqueArchetypesInResults = useMemo(() => {
    const s = new Set(liveResults.map((r) => r.archetype).filter(Boolean));
    return Array.from(s);
  }, [liveResults]);

  function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportCsv() {
    const activeTlds = finalRun?.tlds || tlds;
    const activeRegs = finalRun?.registries || registries;
    const header = [
      'Rank', 'Score', 'Reaction', 'Name', 'Archetype', 'Letters', 'Syllables', 'Sigil', 'TM_Estimate',
      ...activeTlds.map((t) => `.${t}`),
      ...activeRegs,
      'Market_Proxy', 'Recommendation', 'Notes',
    ];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      header.map(esc).join(','),
      ...displayedResults.map((r, i) => [
        r.rank || i + 1,
        r.score,
        r.reaction === 'liked' ? 'LIKED' : r.reaction === 'passed' ? 'PASSED' : '',
        r.name,
        r.archetype,
        getLetterCount(r),
        r.syllables,
        r.sigil,
        r.tmProbability,
        ...activeTlds.map((t) => r.dns?.[t]?.status || 'SKIP'),
        ...activeRegs.map((reg) => r.registries?.[reg]?.status || 'SKIP'),
        r.marketSummary,
        r.recommendation,
        r.note || '',
      ].map(esc).join(',')),
    ];
    downloadFile(rows.join('\n'), 'oracle_survival_matrix.csv', 'text/csv;charset=utf-8');
  }

  function handleExportPdf() {
    if (typeof document === 'undefined' || displayedResults.length === 0) return;
    const activeTlds = finalRun?.tlds || tlds;
    const activeRegs = finalRun?.registries || registries;
    const title = finalRun?.title || runTitle || 'Namespace Oracle Survival Matrix';
    const generatedAt = new Date().toLocaleString();
    const summaryText = finalRun?.pitch || pitch || '';

    const rowsHtml = displayedResults
      .map((rec, idx) => {
        const letters = getLetterCount(rec);
        const dnsStr = activeTlds
          .map((t) => {
            const st = rec.dns?.[t]?.status || 'SKIP';
            return `.${t}:${st === 'FREE' ? 'FREE' : st === 'TAKEN' ? 'TAKEN' : '?'}`;
          })
          .join(' ');
        const regStr = activeRegs
          .map((reg) => {
            const st = rec.registries?.[reg]?.status || 'SKIP';
            return `${reg}:${st === 'FREE' ? 'FREE' : st === 'TAKEN' || st === 'RESERVED' ? st : '?'}`;
          })
          .join(' ');
        const marketStr = rec.marketSummary || '';
        return `<tr>
          <td>${escapeHtml(rec.rank || idx + 1)}</td>
          <td class="${rec.score === 100 ? 'score-100' : rec.score >= 70 ? 'score-mid' : ''}"><strong>${escapeHtml(rec.score)}</strong></td>
          <td>${rec.reaction === 'liked' ? '★ LIKED' : rec.reaction === 'passed' ? 'PASSED' : ''}</td>
          <td><strong>${escapeHtml(rec.name)}</strong><div class="sub">${escapeHtml(rec.archetype)}${rec.note ? ` • ${escapeHtml(rec.note)}` : ''}</div></td>
          <td class="mono">${escapeHtml(letters)}</td>
          <td class="mono">${escapeHtml(rec.syllables)}s ${escapeHtml(rec.sigil || '')}</td>
          <td>${escapeHtml(rec.tmProbability || '')}</td>
          <td class="mono small">${escapeHtml(dnsStr)}</td>
          <td class="mono small">${escapeHtml(regStr)}</td>
          <td class="small">${escapeHtml(marketStr)}</td>
          <td class="small rec">${escapeHtml(rec.recommendation || '')}</td>
        </tr>`;
      })
      .join('');

    const aiBlockHtml = finalRun?.aiSummary
      ? `<div class="ai-box">
          <div class="ai-title">AI Sovereign Verdict &amp; Finalist Critique</div>
          <p>${escapeHtml(finalRun.aiSummary)}</p>
          ${
            Array.isArray(finalRun.aiTopPicks) && finalRun.aiTopPicks.length > 0
              ? `<ul>${finalRun.aiTopPicks
                  .map(
                    (p) =>
                      `<li><strong>${escapeHtml(p.name)}</strong>${
                        p.positioningTagline ? ` &mdash; <em>${escapeHtml(p.positioningTagline)}</em>` : ''
                      }: ${escapeHtml(p.whyItWins || '')}</li>`
                  )
                  .join('')}</ul>`
              : ''
          }
        </div>`
      : '';

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; font-size: 10px; line-height: 1.35; }
    h1 { font-size: 18px; margin: 0 0 4px 0; }
    .meta { color: #475569; font-size: 10px; margin-bottom: 10px; }
    .stats { display: flex; gap: 14px; margin-bottom: 10px; padding: 6px 10px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; font-size: 10px; }
    .ai-box { margin-bottom: 10px; padding: 8px 10px; border: 1px solid #f59e0b; border-radius: 6px; background: #fffbeb; }
    .ai-title { font-weight: 700; color: #92400e; margin-bottom: 4px; }
    .ai-box p { margin: 0 0 4px 0; }
    .ai-box ul { margin: 0; padding-left: 16px; }
    table { width: 100%; border-collapse: collapse; table-layout: auto; }
    th, td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: left; vertical-align: top; }
    th { background: #0f172a; color: #f8fafc; font-size: 9px; text-transform: uppercase; letter-spacing: 0.04em; }
    tr:nth-child(even) td { background: #f8fafc; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .small { font-size: 9px; }
    .sub { color: #64748b; font-size: 9px; font-weight: normal; }
    .score-100 { color: #047857; background: #d1fae5 !important; }
    .score-mid { color: #b45309; background: #fef3c7 !important; }
    .rec { color: #065f46; }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="meta">Generated ${escapeHtml(generatedAt)}${summaryText ? ` &bull; ${escapeHtml(summaryText)}` : ''}</div>
  <div class="stats">
    <span><strong>Shown:</strong> ${displayedResults.length} / ${liveResults.length}</span>
    <span><strong>All Selected TLDs Free:</strong> ${liveStats.allTldsFree}</span>
    <span><strong>.com Free:</strong> ${liveStats.comFree}</span>
    <span><strong>GitHub Free:</strong> ${liveStats.ghFree}</span>
    <span><strong>Score 100:</strong> ${liveStats.cleanSweep}</span>
  </div>
  ${aiBlockHtml}
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Score</th>
        <th>Vote</th>
        <th>Name &amp; Archetype</th>
        <th>Letters</th>
        <th>Syl / Sigil</th>
        <th>TM Est.</th>
        <th>DNS / RDAP / WHOIS</th>
        <th>GitHub &amp; Packages</th>
        <th>Market / TM</th>
        <th>Recommendation</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    const doc = iframe.contentDocument || win?.document;
    if (!doc || !win) {
      document.body.removeChild(iframe);
      onNotify?.('Unable to open print frame for PDF export.', 'error');
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();

    const cleanup = () => {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 500);
    };

    iframe.onload = () => {
      try {
        win.focus();
        win.onafterprint = cleanup;
        win.print();
      } catch {
        cleanup();
      }
      setTimeout(cleanup, 60000);
    };
  }

  function handleImportResultsFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseImportedOracleFile(String(reader.result || ''), file.name);
        if (!parsed.results.length) {
          onNotify?.(`No valid candidates found in ${file.name}.`, 'error');
          return;
        }

        let added = 0;
        let updated = 0;
        setLiveResults((prev) => {
          const map = new Map();
          for (const item of prev) {
            const key = String(item.slug || item.name || '').toLowerCase();
            if (key) map.set(key, item);
          }
          for (const item of parsed.results) {
            const key = String(item.slug || item.name || '').toLowerCase();
            if (!key) continue;
            if (map.has(key)) {
              updated++;
              map.set(key, { ...map.get(key), ...item });
            } else {
              added++;
              map.set(key, item);
            }
          }
          return Array.from(map.values());
        });

        if (parsed.tlds.length > 0) {
          setTlds((prev) => Array.from(new Set([...prev, ...parsed.tlds])));
        }
        if (parsed.registries.length > 0) {
          setRegistries((prev) => Array.from(new Set([...prev, ...parsed.registries])));
        }
        if (parsed.runMeta) {
          setFinalRun((prev) => ({
            ...(prev || {}),
            ...parsed.runMeta,
            tlds: Array.from(new Set([...(prev?.tlds || []), ...parsed.tlds])),
            registries: Array.from(new Set([...(prev?.registries || []), ...parsed.registries])),
          }));
        }
        if (Array.isArray(parsed.conversation) && parsed.conversation.length > 0) {
          setConversation((prev) => (prev.length > 0 ? [...prev, ...parsed.conversation] : parsed.conversation));
        }
        setShowCopilot(true);

        setPhaseMessage(`Imported ${parsed.results.length} candidate(s) from ${file.name}`);
        onNotify?.(`Imported ${parsed.results.length} candidates (${added} new, ${updated} updated) from ${file.name}.`);
      } catch (err) {
        onNotify?.(`Import failed: ${err?.message || 'Invalid JSON/CSV format'}`, 'error');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  }

  function handleSaveSurvivorToCodex(rec) {
    onSaveCodex?.({
      kind: 'item',
      type: 'Title',
      title: rec.name,
      subtitle: `${rec.archetype} • Score ${rec.score}/100`,
      status: 'Shortlisted',
      tags: ['namespace-oracle', rec.archetype, `score-${rec.score}`],
      summary: [
        `Archetype: ${rec.archetype} | Score: ${rec.score}/100 | Syllables: ${rec.syllables} (${rec.sigil})`,
        `TM Proxy Est.: ${rec.tmProbability} | Market: ${rec.marketSummary}`,
        `Sovereign Stack: ${rec.recommendation}`,
      ].join('\n'),
      dmNotes: '',
      data: rec,
    });
    onNotify?.(`Saved "${rec.name}" to Campaign Codex.`);
  }

  const activeTldsDisplay = finalRun?.tlds || tlds;
  const activePkgsDisplay = (finalRun?.registries || registries).filter((r) => r !== 'github');

  return (
    <div className="space-y-6">
      {/* Hidden Import Input */}
      <input
        ref={importInputRef}
        type="file"
        accept=".json,.csv,application/json,text/csv"
        onChange={handleImportResultsFile}
        className="hidden"
      />

      {/* Legal / Trademark Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
        <div>
          <strong className="font-semibold text-amber-300">Namespace Oracle & Automated Registrar:</strong>{' '}
          Live DoH NS, authoritative RDAP/WHOIS, GitHub, NPM/PyPI/Crates, and Steam/App Store checks are empirical availability proxies —{' '}
          <span className="underline">NOT legal trademark clearance</span>. Confirm finalists directly in Class 9 / Class 42:
        </div>
        <div className="flex shrink-0 gap-2">
          <a
            href="https://tmsearch.uspto.gov/"
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-amber-400/40 bg-slate-900/80 px-2.5 py-1 font-medium text-amber-200 hover:bg-slate-800"
          >
            USPTO Search ↗
          </a>
          <a
            href="https://branddb.wipo.int/"
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-amber-400/40 bg-slate-900/80 px-2.5 py-1 font-medium text-amber-200 hover:bg-slate-800"
          >
            WIPO Global Brand ↗
          </a>
        </div>
      </div>

      {/* Config + Saved History Grid */}
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        {/* Main Configuration Card */}
        <div className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-white">1. Concept Pitch & Candidate Pool Engine</h2>
              <p className="text-xs text-slate-400">
                Combine local Ollama creativity with the zero-allocation C++17 <code>./namgen</code> synthesizer, or upload your own list.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/50"
            >
              Ollama: {settings?.model || 'Auto-Detect'} ({settings?.baseUrl || '127.0.0.1:11434'})
            </button>
          </div>

          {/* Preset pills */}
          <div className="flex flex-wrap gap-1.5">
            {PITCH_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setPitch(p.pitch);
                  setKeywords(p.keywords);
                  setRunTitle(`${p.label} Sweep`);
                }}
                className="rounded-full border border-slate-700 bg-slate-950/70 px-3 py-1 text-xs text-slate-300 hover:border-emerald-500/60 hover:text-emerald-300"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Run Title</label>
              <input
                type="text"
                value={runTitle}
                onChange={(e) => setRunTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Theme Keywords (feeds C++ Markov & Portmanteaus)</label>
              <input
                type="text"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                placeholder="deck, creature, moba, rift, spell..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Concept / Product / Game Pitch</label>
            <textarea
              rows={2}
              value={pitch}
              onChange={(e) => setPitch(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {/* Generation Mode & Ratio */}
          <div className="grid gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">Source Mode</label>
              <div className="flex flex-col gap-1.5 text-xs">
                {[
                  { id: 'hybrid', label: '🤖+⚡ Hybrid Ollama + C++17' },
                  { id: 'cpp', label: '⚡ Pure C++17 Engine (Instant)' },
                  { id: 'custom', label: '📋 Custom List / CSV Upload' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`rounded-lg border px-3 py-1.5 text-left font-medium transition ${
                      mode === m.id
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {mode !== 'custom' ? (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Candidate Pool Size: <span className="text-emerald-400">{poolSize}</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[25, 50, 100, 250, 500, 777].map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setPoolSize(sz)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-mono ${
                          poolSize === sz
                            ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                            : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                  {poolSize >= 250 && (
                    <p className="mt-1.5 text-[11px] text-amber-300/90">
                      Tip: {poolSize} candidates takes ~{Math.ceil((poolSize * 0.8) / 60)}–{Math.ceil((poolSize * 1.4) / 60)} min with live Crates/GitHub rate limits. Add <code>GITHUB_TOKEN</code> in Settings for 5,000/hr.
                    </p>
                  )}
                </div>

                <div className="space-y-3">
                  {mode === 'hybrid' && (
                    <div>
                      <div className="mb-1 flex justify-between text-xs text-slate-300">
                        <span>Ollama LLM vs C++17 Split</span>
                        <span className="font-mono text-amber-300">{llmShare}% AI / {100 - llmShare}% C++</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="10"
                        value={llmShare}
                        onChange={(e) => setLlmShare(Number(e.target.value))}
                        className="w-full accent-amber-500"
                      />
                    </div>
                  )}
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-300">Syllable Constraint</label>
                    <select
                      value={syllablePreset}
                      onChange={(e) => setSyllablePreset(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="any">Any Syllables</option>
                      <option value="1-2">1–2 Syllables (Ultra-Punchy)</option>
                      <option value="2-3">2–3 Syllables (Sweet Spot)</option>
                      <option value="2-4">2–4 Syllables (Evocative)</option>
                    </select>
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-2 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-300">
                    Paste Candidate Names or CSV (<code>name,archetype</code> or one per line)
                  </label>
                  <label className="cursor-pointer rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-emerald-300 hover:border-emerald-500">
                    Upload CSV/TXT
                    <input type="file" accept=".csv,.txt" onChange={handleCustomFileUpload} className="hidden" />
                  </label>
                </div>
                <textarea
                  rows={5}
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* 5 Lexical Archetypes */}
          {mode !== 'custom' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  5 Lexical Archetypes
                </span>
                <button
                  type="button"
                  onClick={handleTailorArchetypes}
                  disabled={tailoring}
                  className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/25 disabled:opacity-50"
                >
                  {tailoring ? 'Tailoring...' : '✨ Tailor Archetypes with AI'}
                </button>
              </div>
              <div className="grid gap-2 sm:grid-cols-5">
                {archetypes.map((arch, idx) => (
                  <div key={idx} className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
                    <input
                      type="text"
                      value={arch.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setArchetypes((prev) => prev.map((a, i) => (i === idx ? { ...a, name: val } : a)));
                      }}
                      className="mb-1 w-full bg-transparent text-xs font-bold text-emerald-300 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={arch.description}
                      onChange={(e) => {
                        const val = e.target.value;
                        setArchetypes((prev) => prev.map((a, i) => (i === idx ? { ...a, description: val } : a)));
                      }}
                      className="w-full bg-transparent text-[11px] text-slate-400 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Verification Matrix Controls */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 text-xs font-semibold text-slate-300">DNS + RDAP + WHOIS TLDs</div>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_TLDS.map((tld) => (
                    <button
                      key={tld}
                      type="button"
                      onClick={() => toggleTld(tld)}
                      className={`rounded-md border px-2 py-1 font-mono text-xs ${
                        tlds.includes(tld)
                          ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                          : 'border-slate-800 bg-slate-900 text-slate-500'
                      }`}
                    >
                      .{tld}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-semibold text-slate-300">GitHub & Package Registries</div>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_REGISTRIES.map((reg) => (
                    <button
                      key={reg}
                      type="button"
                      onClick={() => toggleRegistry(reg)}
                      className={`rounded-md border px-2 py-1 font-mono text-xs uppercase ${
                        registries.includes(reg)
                          ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                          : 'border-slate-800 bg-slate-900 text-slate-500'
                      }`}
                    >
                      {reg}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3">
              <div className="flex flex-wrap gap-4 text-xs text-slate-300">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={marketChecks}
                    onChange={(e) => setMarketChecks(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  Steam + Apple App Store Proxy
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={githubRepoSearch}
                    onChange={(e) => setGithubRepoSearch(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  Exact GitHub Repo Count
                </label>
                {mode !== 'cpp' && (
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={enableAiCritique}
                      onChange={(e) => setEnableAiCritique(e.target.checked)}
                      className="accent-amber-500"
                    />
                    AI Executive Critique
                  </label>
                )}
              </div>

              <div className="flex gap-2">
                {running ? (
                  <button
                    type="button"
                    onClick={handleAbort}
                    className="rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-rose-500"
                  >
                    ⏹ Stop Sweep
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleLaunchRun}
                    className="rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white shadow-lg shadow-emerald-900/30 hover:bg-emerald-500"
                  >
                    🔮 Launch Namespace Oracle
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Saved Oracle Runs History */}
        <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">Saved Oracle Runs</h3>
              <span className="text-[11px] text-slate-400">{history.length} archived</span>
            </div>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/20"
              title="Import exported Oracle .json or .csv results to merge and sort"
            >
              Import .json/.csv
            </button>
          </div>
          {history.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
              Completed Oracle sweeps are saved automatically to <code>.namgen-dm/oracle-runs/</code>.
            </div>
          ) : (
            <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
              {history.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-xl border p-2.5 text-xs transition ${
                    finalRun?.id === item.id
                      ? 'border-emerald-500/60 bg-emerald-500/10'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleLoadRun(item.id)}
                      className="text-left font-semibold text-white hover:text-emerald-300"
                    >
                      {item.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRun(item.id)}
                      className="text-slate-500 hover:text-rose-400"
                      title="Delete run"
                    >
                      ×
                    </button>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                    <span>{item.totalCandidates} tested</span>
                    <span className="font-semibold text-emerald-400">{item.cleanSweepCount} Score-100</span>
                  </div>
                  {item.topSurvivors?.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {item.topSurvivors.slice(0, 3).map((s) => (
                        <span key={s.name} className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {s.name} ({s.score})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Live Progress & Attrition Funnel */}
      {(running || liveResults.length > 0 || notice) && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-white">{phaseMessage || 'Oracle Verification'}</div>
              {notice && <div className="mt-1 text-xs text-amber-300">{notice}</div>}
            </div>
            {progress.total > 0 && (
              <div className="font-mono text-xs text-emerald-300">
                {progress.stage.toUpperCase()}: {progress.done} / {progress.total}
              </div>
            )}
          </div>

          {progress.total > 0 && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-amber-400 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.round((progress.done / progress.total) * 100))}%` }}
              />
            </div>
          )}

          {/* Funnel Counters */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: 'Candidates Scanned', value: liveStats.total, color: 'text-white' },
              { label: 'All Selected TLDs Free', value: liveStats.allTldsFree, color: 'text-emerald-300' },
              { label: '.com Unallocated', value: liveStats.comFree, color: 'text-cyan-300' },
              { label: 'GitHub Handle Free', value: liveStats.ghFree, color: 'text-amber-300' },
              { label: 'Clean Sweep (Score 100)', value: liveStats.cleanSweep, color: 'text-emerald-400' },
            ].map((stat) => (
              <div key={stat.label} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                <div className={`text-xl font-bold font-mono ${stat.color}`}>{stat.value}</div>
                <div className="text-[11px] text-slate-400">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AI Executive Critique Card */}
      {finalRun?.aiSummary && (
        <div className="space-y-3 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-slate-900 to-slate-950 p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-amber-300">✨ AI Sovereign Verdict & Finalist Critique</h3>
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] text-amber-200">
              Phonoaesthetics + Verified Availability
            </span>
          </div>
          <p className="text-sm leading-relaxed text-slate-200">{finalRun.aiSummary}</p>
          {Array.isArray(finalRun.aiTopPicks) && finalRun.aiTopPicks.length > 0 && (
            <div className="grid gap-3 pt-1 sm:grid-cols-5">
              {finalRun.aiTopPicks.map((pick, i) => (
                <div key={i} className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                  <div className="text-sm font-bold text-emerald-300">{pick.name}</div>
                  {pick.positioningTagline && (
                    <div className="mt-0.5 text-[11px] italic text-amber-200/90">{pick.positioningTagline}</div>
                  )}
                  <p className="mt-1.5 text-xs text-slate-400">{pick.whyItWins}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Collaborative Naming Co-Pilot & Suggestions Card */}
      {(showCopilot || liveResults.length > 0 || conversation.length > 0) && (
        <div className="space-y-4 rounded-2xl border border-indigo-500/40 bg-gradient-to-br from-slate-900/95 to-slate-950 p-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-white">
                <span>💬</span>
                <span>Collaborative Naming Co-Pilot</span>
                <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-mono text-amber-300">
                  ★ {likedCandidates.length} Liked
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Mark names you like, add your own suggestions, and ask the AI to generate &amp; live-verify more names in the same direction.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs">
                <span className="text-slate-500">As:</span>
                <input
                  type="text"
                  value={collaboratorName}
                  onChange={(e) => setCollaboratorName(e.target.value)}
                  placeholder="Your name"
                  className="w-20 bg-transparent text-slate-100 focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={savingSession || (liveResults.length === 0 && conversation.length === 0)}
                onClick={handleSaveSession}
                className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
              >
                {savingSession ? 'Saving...' : '💾 Save Session'}
              </button>
            </div>
          </div>

          {/* Active Liked Shortlist Bar & Quick Prompts */}
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-mono text-[10px] uppercase tracking-wider text-amber-300 mr-1">
                Shortlist:
              </span>
              {likedCandidates.length === 0 ? (
                <span className="text-slate-500 italic">
                  Click ★ on any row in the Survival Matrix below to guide the AI toward your favorites.
                </span>
              ) : (
                likedCandidates.map((c) => (
                  <span
                    key={c.slug || c.name}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200"
                  >
                    <span>★ {c.name}</span>
                    <span className="font-mono text-[10px] text-amber-300/80">{getLetterCount(c)}L</span>
                    <button
                      type="button"
                      onClick={() => toggleReaction(c.slug || c.name, 'liked')}
                      className="ml-0.5 text-amber-300/70 hover:text-white"
                      title="Remove from shortlist"
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                disabled={conversing}
                onClick={() => {
                  const targetCount = chatCount > 0 ? chatCount : 12;
                  handleConverseOrSuggest({
                    message:
                      likedCandidates.length > 0
                        ? `Generate ${targetCount} more crisp, brandable names closely matching the vibe, roots, and sound of our liked favorites: ${likedCandidates.map((c) => c.name).join(', ')}.`
                        : `Generate ${targetCount} distinctive, crisp brandable names for this concept.`,
                    generateCount: targetCount,
                    maxLetters: chatMaxLetters,
                    userLabel: likedCandidates.length > 0 ? `✨ Generate ${targetCount} more like ★ Liked` : `✨ Generate ${targetCount} fresh ideas`,
                  });
                }}
                className="rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-50"
              >
                ✨ Generate Similar
              </button>
              <button
                type="button"
                disabled={conversing}
                onClick={() =>
                  handleConverseOrSuggest({
                    message: `Give me 12 ultra-short names (6 letters or fewer) inspired by our favorites for clean .com domains.`,
                    generateCount: 12,
                    maxLetters: 6,
                    userLabel: '📏 Shorter (≤6 letters) like ★ Liked',
                  })
                }
                className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
              >
                📏 Shorter ≤6 Letters
              </button>
              <button
                type="button"
                disabled={conversing}
                onClick={() =>
                  handleConverseOrSuggest({
                    message: `Blend the strongest phonetic roots and syllables from our liked favorites (${likedCandidates.map((c) => c.name).join(', ') || 'top survivors'}) into 12 cohesive portmanteaus.`,
                    generateCount: 12,
                    maxLetters: chatMaxLetters,
                    userLabel: '🔀 Blend ★ Liked roots',
                  })
                }
                className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
              >
                🔀 Blend Favorites
              </button>
              <button
                type="button"
                disabled={conversing || likedCandidates.length === 0}
                onClick={() =>
                  handleConverseOrSuggest({
                    message: `Compare and critique our liked shortlist (${likedCandidates.map((c) => c.name).join(', ')}). Which stand out most for memorability, pronunciation, and domain strength?`,
                    generateCount: 0,
                    includeBruteforce2to5: false,
                    userLabel: '⚖️ Critique ★ Liked shortlist',
                  })
                }
                className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
              >
                ⚖️ Critique Shortlist
              </button>
              <button
                type="button"
                disabled={conversing}
                onClick={() =>
                  handleConverseOrSuggest({
                    message: '',
                    generateCount: 0,
                    includeBruteforce2to5: true,
                    bfCount: bruteforceCount,
                    bfPronounceable: bruteforcePronounceable,
                    userLabel: `⚡ Brute-Force 2–5L .${(finalRun?.tlds || tlds)[0] || 'com'} domains`,
                  })
                }
                className="rounded-lg border border-fuchsia-500/40 bg-fuchsia-500/15 px-2.5 py-1 text-[11px] font-semibold text-fuchsia-200 hover:bg-fuchsia-500/25 disabled:opacity-50"
                title="Run C++17 BruteForceDomainSearch for available 2–5 letter domains and append them to the table"
              >
                ⚡ Brute-Force 2–5L Domains
              </button>
            </div>
          </div>

          {/* Add Manual Suggestion Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!suggestionInput.trim()) return;
              const vals = suggestionInput;
              setSuggestionInput('');
              handleConverseOrSuggest({
                manualSuggestions: vals,
                generateCount: 0,
              });
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              type="text"
              value={suggestionInput}
              onChange={(e) => setSuggestionInput(e.target.value)}
              placeholder="Add your own name ideas (comma-separated, e.g. Vexil, Kaelix, Runepact)..."
              className="min-w-[240px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={conversing || !suggestionInput.trim()}
              className="rounded-xl border border-emerald-500/50 bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              + Add &amp; Verify Live
            </button>
          </form>

          {/* Conversation Thread */}
          {conversation.length > 0 && (
            <div
              ref={chatScrollRef}
              className="max-h-80 space-y-2.5 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60 p-3"
            >
              {conversation.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl border p-3 text-xs ${
                      isUser
                        ? 'ml-6 border-slate-700 bg-slate-900/90 text-slate-200'
                        : 'mr-6 border-indigo-500/30 bg-indigo-950/25 text-slate-100'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between text-[10px] font-mono uppercase tracking-wider">
                      <span className={isUser ? 'text-emerald-300' : 'text-indigo-300'}>
                        {isUser ? msg.author || 'You' : 'Naming Co-Pilot'}
                      </span>
                      <span className="text-slate-500">
                        {msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                      </span>
                    </div>
                    <p className="whitespace-pre-line leading-relaxed">{msg.content}</p>
                    {Array.isArray(msg.candidates) && msg.candidates.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {msg.candidates.map((cand) => {
                          const match = liveResults.find(
                            (r) => String(r.slug || r.name).toLowerCase() === String(cand.slug || cand.name).toLowerCase()
                          );
                          const isLiked = match?.reaction === 'liked';
                          return (
                            <button
                              key={cand.slug || cand.name}
                              type="button"
                              onClick={() => toggleReaction(cand.slug || cand.name, 'liked')}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-mono transition ${
                                isLiked
                                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-500/50'
                              }`}
                              title="Toggle ★ Like"
                            >
                              <span>{isLiked ? '★' : '☆'}</span>
                              <span className="font-sans font-semibold">{cand.name}</span>
                              <span className="text-[10px] text-slate-400">{cand.letters}L</span>
                              <span
                                className={
                                  cand.score === 100
                                    ? 'text-emerald-300'
                                    : cand.score >= 70
                                    ? 'text-amber-300'
                                    : 'text-slate-400'
                                }
                              >
                                {cand.score}
                              </span>
                              {cand.comStatus === 'FREE' && (
                                <span className="text-[10px] text-emerald-400">.com✓</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
              {conversing && (
                <div className="mr-6 rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-2.5 text-xs text-indigo-300 animate-pulse">
                  Thinking &amp; running live namespace checks...
                </div>
              )}
            </div>
          )}

          {/* Chat Input Row */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatInput.trim() && chatCount <= 0) return;
              const msg = chatInput;
              setChatInput('');
              handleConverseOrSuggest({
                message: msg,
                generateCount: chatCount,
                maxLetters: chatMaxLetters,
              });
            }}
            className="flex flex-wrap items-center gap-2 text-xs"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder='Ask the AI Co-Pilot (e.g. "Make it punchier and more mythic, avoid -ix endings")...'
              className="min-w-[240px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none"
            />
            <select
              value={chatCount}
              onChange={(e) => setChatCount(Number(e.target.value))}
              className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-slate-200"
              title="How many new verified candidates to generate"
            >
              <option value={0}>Chat Only (0)</option>
              <option value={8}>+8 Names</option>
              <option value={12}>+12 Names</option>
              <option value={20}>+20 Names</option>
              <option value={50}>+50 Names</option>
              <option value={100}>+100 Names</option>
              <option value={200}>+200 Names</option>
              <option value={333}>+333 Names</option>
            </select>
            <select
              value={chatMaxLetters}
              onChange={(e) => setChatMaxLetters(Number(e.target.value))}
              className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-slate-200"
              title="Optional max letter count"
            >
              <option value={0}>Any Length</option>
              <option value={5}>≤5 Letters</option>
              <option value={6}>≤6 Letters</option>
              <option value={7}>≤7 Letters</option>
              <option value={8}>≤8 Letters</option>
            </select>
            <button
              type="submit"
              disabled={conversing}
              className="rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {conversing ? 'Working...' : 'Ask Oracle ✨'}
            </button>
          </form>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={autoBruteforce2to5}
                onChange={(e) => setAutoBruteforce2to5(e.target.checked)}
                className="accent-fuchsia-500"
              />
              <span>+ Auto-add 2–5L Brute-Force domains (C++17)</span>
            </label>
            {autoBruteforce2to5 && (
              <>
                <label className="flex items-center gap-1.5 cursor-pointer text-slate-400">
                  <input
                    type="checkbox"
                    checked={bruteforcePronounceable}
                    onChange={(e) => setBruteforcePronounceable(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>Pronounceable</span>
                </label>
                <select
                  value={bruteforceCount}
                  onChange={(e) => setBruteforceCount(Number(e.target.value))}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-200"
                >
                  <option value={10}>Up to 10</option>
                  <option value={20}>Up to 20</option>
                  <option value={40}>Up to 40</option>
                </select>
              </>
            )}
          </div>
        </div>
      )}

      {/* Survival Matrix Table */}
      {liveResults.length > 0 && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-bold text-white">
              Survival Matrix ({displayedResults.length} shown of {liveResults.length})
            </h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20"
                title="Import and merge another person's exported Oracle .json or .csv"
              >
                Import .json/.csv
              </button>
              {finalRun?.markdown && (
                <button
                  type="button"
                  onClick={() => downloadFile(finalRun.markdown, 'survival_matrix.md', 'text/markdown;charset=utf-8')}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-emerald-500"
                >
                  Export .md
                </button>
              )}
              <button
                type="button"
                onClick={handleExportCsv}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-emerald-500"
              >
                Export .csv
              </button>
              <button
                type="button"
                onClick={() => downloadFile(
                  JSON.stringify({
                    title: finalRun?.title || runTitle || 'Namespace Oracle Session',
                    pitch: finalRun?.pitch || pitch,
                    exportedBy: collaboratorName || 'Me',
                    exportedAt: new Date().toISOString(),
                    tlds: finalRun?.tlds || tlds,
                    registries: finalRun?.registries || registries,
                    conversation,
                    results: displayedResults,
                  }, null, 2),
                  'oracle_session.json',
                  'application/json'
                )}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-emerald-500"
              >
                Export .json
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/25"
              >
                Export .pdf
              </button>
            </div>
          </div>

          {/* Filter & Sort Bar */}
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter candidates..."
              className="w-48 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <select
              value={archFilter}
              onChange={(e) => setArchFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200"
            >
              <option value="ALL">All Archetypes</option>
              {uniqueArchetypesInResults.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200"
            >
              <option value="score">Sort: Sovereign Score</option>
              <option value="liked">Sort: ★ Liked First</option>
              <option value="letters-asc">Sort: Fewest Letters</option>
              <option value="letters-desc">Sort: Most Letters</option>
              <option value="syllables">Sort: Shortest Syllables</option>
              <option value="name">Sort: A–Z</option>
            </select>
            <label className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-slate-300">
              <input
                type="checkbox"
                checked={likedOnly}
                onChange={(e) => setLikedOnly(e.target.checked)}
                className="accent-amber-500"
              />
              ★ Liked Only ({likedCandidates.length})
            </label>
            <label className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-slate-300">
              <input
                type="checkbox"
                checked={hidePassed}
                onChange={(e) => setHidePassed(e.target.checked)}
                className="accent-rose-500"
              />
              Hide Passed ({passedCandidates.length})
            </label>
            <label className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-slate-300">
              <input
                type="checkbox"
                checked={cleanSweepOnly}
                onChange={(e) => setCleanSweepOnly(e.target.checked)}
                className="accent-emerald-500"
              />
              Score 100 Only
            </label>
            <label className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-slate-300">
              <input
                type="checkbox"
                checked={comFreeOnly}
                onChange={(e) => setComFreeOnly(e.target.checked)}
                className="accent-emerald-500"
              />
              .com Free Only
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3">Score</th>
                  <th className="py-2 pr-3">Vote / Riff</th>
                  <th className="py-2 pr-3">Name & Archetype</th>
                  <th className="py-2 pr-3">
                    <button
                      type="button"
                      onClick={() => setSortBy((prev) => (prev === 'letters-asc' ? 'letters-desc' : 'letters-asc'))}
                      className="inline-flex items-center gap-1 uppercase tracking-wider text-slate-400 hover:text-white transition-colors"
                      title="Sort by number of letters"
                    >
                      <span>Letters</span>
                      <span className="text-[10px]">
                        {sortBy === 'letters-asc' ? '↑' : sortBy === 'letters-desc' ? '↓' : '↕'}
                      </span>
                    </button>
                  </th>
                  <th className="py-2 pr-3">Syl / Sigil</th>
                  <th className="py-2 pr-3">TM Est.</th>
                  <th className="py-2 pr-3">DNS / RDAP / WHOIS</th>
                  <th className="py-2 pr-3">GitHub & Packages</th>
                  <th className="py-2 pr-3">Market / TM Verify</th>
                  <th className="py-2 pr-3">Recommendation</th>
                  <th className="py-2 text-right">Vault</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {displayedResults.map((rec, idx) => {
                  const recKey = rec.slug || rec.name;
                  const isLiked = rec.reaction === 'liked';
                  const isPassed = rec.reaction === 'passed';
                  const isEditingNote = editingNoteSlug === recKey;
                  return (
                  <tr
                    key={recKey}
                    className={`hover:bg-slate-800/30 ${
                      isLiked
                        ? 'bg-amber-500/5'
                        : isPassed
                        ? 'opacity-50'
                        : ''
                    }`}
                  >
                    <td className="py-2.5 pr-3 font-mono text-slate-400">{rec.rank || idx + 1}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`inline-block rounded-md px-2 py-0.5 font-mono font-bold ${
                          rec.score === 100
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : rec.score >= 70
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {rec.score}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => toggleReaction(recKey, 'liked')}
                          title={isLiked ? 'Remove ★ Like' : 'Mark ★ Liked'}
                          className={`rounded border px-1.5 py-0.5 text-xs transition ${
                            isLiked
                              ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                              : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-amber-500/50 hover:text-amber-300'
                          }`}
                        >
                          {isLiked ? '★' : '☆'}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleReaction(recKey, 'passed')}
                          title={isPassed ? 'Restore passed name' : 'Pass / exclude from AI direction'}
                          className={`rounded border px-1.5 py-0.5 text-xs transition ${
                            isPassed
                              ? 'border-rose-400 bg-rose-500/25 text-rose-200'
                              : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-rose-500/50 hover:text-rose-300'
                          }`}
                        >
                          ✕
                        </button>
                        <button
                          type="button"
                          disabled={conversing}
                          onClick={() =>
                            handleConverseOrSuggest({
                              message: `Generate 8 more brandable names very similar in feel, length, and phonetics to "${rec.name}"${rec.note ? ` (note: ${rec.note})` : ''}.`,
                              generateCount: 8,
                              maxLetters: chatMaxLetters,
                              focusLiked: [rec],
                              userLabel: `✨ More like "${rec.name}"`,
                            })
                          }
                          title={`Generate more names like ${rec.name}`}
                          className="rounded border border-indigo-500/40 bg-indigo-500/15 px-1.5 py-0.5 text-xs text-indigo-200 hover:bg-indigo-500/30 disabled:opacity-40"
                        >
                          ✨
                        </button>
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-bold text-white">{rec.name}</div>
                      <div className="text-[11px] text-slate-400">{rec.archetype}</div>
                      {isEditingNote ? (
                        <input
                          type="text"
                          autoFocus
                          value={rec.note || ''}
                          onChange={(e) => updateCandidateNote(recKey, e.target.value)}
                          onBlur={() => setEditingNoteSlug(null)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === 'Escape') setEditingNoteSlug(null);
                          }}
                          placeholder="Add feedback note..."
                          className="mt-1 w-44 rounded border border-indigo-500/50 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-100 focus:outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditingNoteSlug(recKey)}
                          className="mt-0.5 block max-w-[180px] truncate text-left text-[10px] text-slate-500 hover:text-indigo-300"
                          title={rec.note || 'Click to add a feedback note'}
                        >
                          {rec.note ? `💬 ${rec.note}` : '+ note'}
                        </button>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      {(() => {
                        const letters = getLetterCount(rec);
                        const colorClass =
                          letters <= 6
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : letters <= 8
                            ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                            : 'bg-slate-800/80 text-slate-300 border-slate-700';
                        return (
                          <span className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${colorClass}`}>
                            {letters}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-slate-300">{rec.syllables}s</span>
                        <span className="font-mono text-[11px] text-cyan-300">{rec.sigil}</span>
                        <button
                          type="button"
                          onClick={() => speakWord(rec.name)}
                          title="Pronounce via Web Speech"
                          className="rounded px-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          🔊
                        </button>
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-[11px] text-slate-300">{rec.tmProbability}</td>
                    <td className="py-2.5 pr-3">
                      <div className="flex flex-wrap gap-1">
                        {activeTldsDisplay.map((t) => {
                          const st = rec.dns?.[t]?.status || 'SKIP';
                          return (
                            <span key={t} className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${statusBadgeClass(st)}`}>
                              .{t}:{st === 'FREE' ? '✓' : st === 'TAKEN' ? '✗' : '?'}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex flex-wrap gap-1">
                        {rec.registries?.github && (
                          <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${statusBadgeClass(rec.registries.github.status)}`}>
                            GH:{rec.registries.github.status}
                          </span>
                        )}
                        {activePkgsDisplay.map((pkg) => {
                          const st = rec.registries?.[pkg]?.status || 'SKIP';
                          return (
                            <span key={pkg} className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${statusBadgeClass(st)}`}>
                              {pkg}:{st === 'FREE' ? '✓' : st === 'TAKEN' ? '✗' : '?'}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="max-w-[190px] truncate text-[11px] text-slate-300" title={rec.marketSummary}>
                        {rec.marketSummary}
                      </div>
                      <div className="mt-0.5 flex gap-2 text-[10px]">
                        <a
                          href={`https://tmsearch.uspto.gov/search/search-results?query=${encodeURIComponent(rec.name)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-amber-300 hover:underline"
                        >
                          USPTO ↗
                        </a>
                        <a
                          href={`https://branddb.wipo.int/en/quicksearch/brand/${encodeURIComponent(rec.name)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-cyan-300 hover:underline"
                        >
                          WIPO ↗
                        </a>
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-emerald-300">{rec.recommendation}</td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSaveSurvivorToCodex(rec)}
                        className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:border-emerald-500"
                      >
                        Codex +
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
