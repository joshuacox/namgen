import { NextResponse } from 'next/server';
import { nameChecker } from 'namgen.js/node';
import {
  getSettings,
  listOracleRuns,
  getOracleRun,
  saveOracleRun,
  deleteOracleRun,
  MASKED_SECRET,
} from '../../../lib/localStore';
import { oraclePoolCpp, blendCpp, bruteforceDomainsCpp } from '../../../lib/cppNamgen';
import { chatCompletion, extractJsonPayload } from '../../../lib/ollamaClient';
import { createSseStream } from '../../../lib/sse';

export const dynamic = 'force-dynamic';

const DEFAULT_ARCHETYPES = [
  { name: 'Arcane/Cyberpunk', description: 'Evocative dark/runic tech-fusions (e.g., Hexgrid, Sigilcast, Neonpakt)' },
  { name: 'Classical Etymology', description: 'Latin/Greek roots built for gravitas (e.g., Bellumancy, Locuspact, Aegisdeck)' },
  { name: 'Punchy Portmanteaus', description: 'Snappy fused concept blends (e.g., Deckbrawl, Spellclash, Summonrift)' },
  { name: 'Functional Minimalist', description: 'Crisp two-word plain nouns/verbs (e.g., Draftlane, Cardrift, Pactline)' },
  { name: 'Sovereign Neologisms', description: 'Zero-collision coined phonetic names (e.g., Vexora, Kaelith, Orvaxis)' },
];

function heuristicTailoredArchetypes(pitch) {
  const low = String(pitch || '').toLowerCase();
  if (low.includes('cli') || low.includes('dev') || low.includes('sdk') || low.includes('api')) {
    return [
      { name: 'Systems Brutalism', description: 'Tight infra & compiler roots (e.g., Forkgrid, Kernlock, Byteweave)' },
      { name: 'Classical Etymology', description: 'Precision Latin/Greek tech nouns (e.g., Nexarith, Logica, Vectrix)' },
      { name: 'Punchy Portmanteaus', description: 'Verb + tool blends (e.g., Shipforge, Lintsnap, Diffcraft)' },
      { name: 'Functional Minimalist', description: 'Zero-fluff utility compounds (e.g., Tracekit, Pipehub, Runbox)' },
      { name: 'Sovereign Neologisms', description: 'Clean trademarkable coinages (e.g., Vexor, Kaelis, Zynix)' },
    ];
  }
  return DEFAULT_ARCHETYPES;
}

function parseCustomCandidateList(rawText, defaultArchetype = 'Custom') {
  const lines = String(rawText || '').split(/\r?\n/);
  const list = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^name[\t,; ]+archetype/i.test(trimmed)) continue;
    const parts = trimmed.split(/[\t,;]+/).map((p) => p.trim()).filter(Boolean);
    if (parts.length === 2 && !trimmed.includes(' ')) {
      list.push({ name: parts[0], archetype: parts[1] });
    } else if (trimmed.includes(',') && parts.length === 2) {
      list.push({ name: parts[0], archetype: parts[1] });
    } else {
      for (const token of parts) {
        if (token.length >= 2) list.push({ name: token, archetype: defaultArchetype });
      }
    }
  }
  return list;
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (id) {
      const run = await getOracleRun(id);
      if (!run) return NextResponse.json({ error: 'Run not found' }, { status: 404 });
      return NextResponse.json({ run });
    }
    const runs = await listOracleRuns();
    return NextResponse.json({ runs });
  } catch (err) {
    return NextResponse.json({ error: err?.message || 'Failed to read oracle runs' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });
    const removed = await deleteOracleRun(id);
    return NextResponse.json({ removed });
  } catch (err) {
    return NextResponse.json({ error: err?.message || 'Failed to delete oracle run' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { action = 'stream-run' } = body || {};
    const savedSettings = await getSettings();
    const settings = {
      ...savedSettings,
      provider: body.provider || savedSettings.provider,
      baseUrl: body.baseUrl || savedSettings.baseUrl,
      model: body.model || savedSettings.model,
      apiKey: body.apiKey && body.apiKey !== MASKED_SECRET ? body.apiKey : savedSettings.apiKey,
      temperature: body.temperature !== undefined ? Number(body.temperature) : savedSettings.temperature,
      numCtx: body.numCtx !== undefined ? Number(body.numCtx) : savedSettings.numCtx,
    };

    if (action === 'tailor-archetypes') {
      const pitch = String(body.pitch || '').trim();
      try {
        const res = await chatCompletion(settings, {
          jsonMode: true,
          messages: [
            {
              role: 'system',
              content:
                'Return strictly valid JSON: {"archetypes":[{"name":string,"description":string,"keywords":[string]}]}. Design exactly 5 distinct lexical archetypes tailored for naming the user\'s concept.',
            },
            { role: 'user', content: `Concept Pitch:\n${pitch || 'A deck-building creature-collecting MOBA game'}` },
          ],
        });
        const parsed = extractJsonPayload(res.content);
        if (parsed && Array.isArray(parsed.archetypes) && parsed.archetypes.length >= 3) {
          return NextResponse.json({ archetypes: parsed.archetypes.slice(0, 5), fallback: false });
        }
      } catch {}
      return NextResponse.json({ archetypes: heuristicTailoredArchetypes(pitch), fallback: true });
    }

    if (action === 'save-session') {
      const results = Array.isArray(body.results) ? body.results : [];
      const stats = {
        total: results.length,
        cleanSweep: results.filter((r) => Number(r.score) === 100).length,
        highScore: results.filter((r) => Number(r.score) >= 75).length,
      };
      const saved = await saveOracleRun({
        id: body.id || undefined,
        title: String(body.title || 'Collaborative Naming Session').trim(),
        pitch: String(body.pitch || '').trim(),
        mode: body.mode || 'collaborative',
        keywords: Array.isArray(body.keywords) ? body.keywords : String(body.keywords || '').split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean),
        archetypes: Array.isArray(body.archetypes) ? body.archetypes : DEFAULT_ARCHETYPES,
        tlds: Array.isArray(body.tlds) ? body.tlds : nameChecker.DEFAULT_TLDS,
        registries: Array.isArray(body.registries) ? body.registries : nameChecker.DEFAULT_REGISTRIES,
        stats,
        results,
        conversation: Array.isArray(body.conversation) ? body.conversation : [],
        aiSummary: String(body.aiSummary || ''),
        aiTopPicks: Array.isArray(body.aiTopPicks) ? body.aiTopPicks : [],
        markdown: String(body.markdown || ''),
      });
      return NextResponse.json({ run: saved });
    }

    if (action === 'converse') {
      return createSseStream(request, async ({ send, signal }) => {
        const message = String(body.message || '').trim();
        const author = String(body.author || 'You').trim() || 'You';
        const rawManual = Array.isArray(body.manualSuggestions)
          ? body.manualSuggestions.join('\n')
          : String(body.manualSuggestions || '');
        const generateCount = Math.max(0, Math.min(333, Number(body.generateCount ?? 12)));
        const maxLetters = Number(body.maxLetters) > 0 ? Number(body.maxLetters) : 0;
        const includeBruteforce2to5 = Boolean(body.includeBruteforce2to5);
        const bruteforceCount = Math.max(1, Math.min(100, Number(body.bruteforceCount) || 20));
        const bruteforceMinLen = Math.max(2, Math.min(5, Number(body.bruteforceMinLen) || 2));
        const bruteforceMaxLen = Math.max(bruteforceMinLen, Math.min(5, Number(body.bruteforceMaxLen) || 5));
        const bruteforceMaxProbes = Math.max(50, Math.min(5000, Number(body.bruteforceMaxProbes) || 600));
        const bruteforcePronounceable = body.bruteforcePronounceable !== false;
        const pitch = String(body.pitch || '').trim();
        const keywords = Array.isArray(body.keywords)
          ? body.keywords
          : String(body.keywords || '').split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
        const likedNames = Array.isArray(body.likedNames) ? body.likedNames : [];
        const passedNames = Array.isArray(body.passedNames) ? body.passedNames : [];
        const existingNames = Array.isArray(body.existingNames) ? body.existingNames : [];
        const conversationHistory = Array.isArray(body.conversationHistory) ? body.conversationHistory.slice(-8) : [];
        const tlds = Array.isArray(body.tlds) ? body.tlds : nameChecker.DEFAULT_TLDS;
        const registries = Array.isArray(body.registries) ? body.registries : nameChecker.DEFAULT_REGISTRIES;
        const marketChecks = body.marketChecks !== false;
        const githubRepoSearch = Boolean(body.githubRepoSearch);

        const seenSlugs = new Set(existingNames.map((n) => nameChecker.toSlug(n)).filter(Boolean));
        const rawPool = [];
        const metaBySlug = new Map();

        // 1. Parse manual user suggestions first
        const manualParsed = parseCustomCandidateList(rawManual, `Suggested (${author})`);
        for (const item of manualParsed) {
          const clean = String(item.name || '').replace(/[^a-zA-Z0-9]/g, '');
          const slug = nameChecker.toSlug(clean);
          if (clean.length < 2 || !slug || seenSlugs.has(slug)) continue;
          seenSlugs.add(slug);
          const display = clean.charAt(0).toUpperCase() + clean.slice(1);
          const meta = {
            archetype: item.archetype || `Suggested (${author})`,
            rationale: `Suggested by ${author}`,
            note: `Suggested by ${author}`,
            reaction: 'liked',
            source: 'human',
          };
          metaBySlug.set(slug, meta);
          rawPool.push({
            name: display,
            slug,
            archetype: meta.archetype,
            syllables: nameChecker.countSyllables(clean),
            sigil: nameChecker.pronunciationSigil(clean),
            ...meta,
          });
        }

        let assistantReply = '';
        let fallbackUsed = false;

        // Case A: Direct manual suggestion verification only
        if (manualParsed.length > 0 && generateCount === 0 && !message && !includeBruteforce2to5) {
          assistantReply = rawPool.length > 0
            ? `Added and running live namespace checks on ${rawPool.length} custom suggestion(s) from ${author}.`
            : `All of those suggestions are already in the table (skipped duplicates).`;
        } else if (includeBruteforce2to5 && generateCount === 0 && !message) {
          assistantReply = '';
        } else {
          // Case B: Conversational AI Co-Pilot + similar name synthesis
          send('phase', {
            phase: 'thinking',
            message: generateCount > 0
              ? 'Naming Co-Pilot is analyzing your liked shortlist & crafting suggestions...'
              : 'Naming Co-Pilot is reviewing your shortlist...',
          });

          const likedSummary = likedNames.length > 0
            ? likedNames.map((l) => {
                const parts = [`${l.name}`];
                if (l.letters) parts.push(`${l.letters} letters`);
                if (l.syllables) parts.push(`${l.syllables} syl`);
                if (l.archetype) parts.push(l.archetype);
                const noteTxt = l.note ? ` — note: "${l.note}"` : '';
                return `- ${parts.join(', ')}${noteTxt}`;
              }).join('\n')
            : '(none liked yet)';

          const passedSummary = passedNames.length > 0
            ? passedNames.slice(0, 40).join(', ')
            : '(none)';

          const existingSample = existingNames.slice(0, 60).join(', ');
          const maxLenInstruction = maxLetters > 0
            ? `Every suggested name MUST be ${maxLetters} letters or fewer.`
            : 'Prefer crisp, memorable single-word or tight compound names (4-10 letters).';

          const systemPrompt =
            'You are a sharp Principal Brand Strategist & Phonoaesthetician collaborating in a live naming session. ' +
            'Respond strictly with valid JSON matching: ' +
            '{"reply": string, "suggestions": [{"name": string, "archetype": string, "rationale": string}]}. ' +
            (generateCount > 0
              ? `Generate exactly ${generateCount} brand-new candidate names (letters only, no spaces or hyphens). ${maxLenInstruction} ` +
                'Never repeat any name from the existing or passed lists. Closely mirror the phonetic feel, roots, and vibe of the liked favorites and the user request.'
              : 'The user wants feedback/discussion only, so return "suggestions": [] and focus your "reply" on insightful critique and comparisons.');

          const contextBlock = [
            `Concept Pitch: ${pitch || 'General brand/product naming'}`,
            `Keywords: ${keywords.join(', ') || 'none'}`,
            `Liked Favorites:\n${likedSummary}`,
            `Passed / Avoid: ${passedSummary}`,
            `Already Explored (do not repeat): ${existingSample || '(none)'}`,
            maxLetters > 0 ? `Hard Max Letters: ${maxLetters}` : null,
            `Current User (${author}): ${message || `Please generate ${generateCount} more names similar to our liked favorites.`}`,
          ].filter(Boolean).join('\n\n');

          const llmMessages = [
            { role: 'system', content: systemPrompt },
            ...conversationHistory.map((m) => ({
              role: m.role === 'assistant' ? 'assistant' : 'user',
              content: m.role === 'assistant'
                ? String(m.content || '')
                : `${m.author || 'User'}: ${String(m.content || '')}`,
            })),
            { role: 'user', content: contextBlock },
          ];

          let aiSuggestionsAdded = 0;
          try {
            const res = await chatCompletion(settings, {
              jsonMode: true,
              signal,
              messages: llmMessages,
            });
            const parsed = extractJsonPayload(res.content);
            if (parsed && typeof parsed.reply === 'string') {
              assistantReply = parsed.reply.trim();
            }
            const items = Array.isArray(parsed?.suggestions)
              ? parsed.suggestions
              : Array.isArray(parsed?.names)
              ? parsed.names
              : [];
            if (generateCount > 0) {
              for (const item of items) {
                if (aiSuggestionsAdded >= generateCount) break;
                const candName = typeof item === 'string' ? item : item?.name;
                const clean = String(candName || '').replace(/[^a-zA-Z]/g, '');
                const slug = nameChecker.toSlug(clean);
                if (clean.length < 3 || !slug || seenSlugs.has(slug)) continue;
                if (maxLetters > 0 && clean.length > maxLetters) continue;
                seenSlugs.add(slug);
                aiSuggestionsAdded++;
                const display = clean.charAt(0).toUpperCase() + clean.slice(1);
                const arch = (typeof item === 'object' && item?.archetype) ? String(item.archetype).trim() : 'AI Riff';
                const rat = (typeof item === 'object' && item?.rationale) ? String(item.rationale).trim() : '';
                const meta = {
                  archetype: arch,
                  rationale: rat,
                  note: rat,
                  reaction: null,
                  source: 'llm',
                };
                metaBySlug.set(slug, meta);
                rawPool.push({
                  name: display,
                  slug,
                  archetype: arch,
                  syllables: nameChecker.countSyllables(clean),
                  sigil: nameChecker.pronunciationSigil(clean),
                  ...meta,
                });
              }
            }
          } catch (err) {
            fallbackUsed = true;
            if (!assistantReply) {
              assistantReply = `Local LLM was unavailable (${err?.message || 'unreachable'}). `;
            }
          }

          // Fallback to C++17 stem-blending if AI returned fewer suggestions than requested
          const neededFallback = generateCount > 0 ? generateCount - aiSuggestionsAdded : 0;
          if (neededFallback > 0 && !signal.aborted) {
            fallbackUsed = true;
            const stems = [];
            for (const l of likedNames) {
              const s = nameChecker.toSlug(l.name).replace(/[^a-z]/g, '');
              if (s.length >= 4) {
                stems.push(s.slice(0, 3), s.slice(0, 4), s.slice(-3), s.slice(-4));
              } else if (s.length >= 2) {
                stems.push(s);
              }
            }
            const blendSeeds = Array.from(new Set([...stems, ...keywords])).filter((w) => w && w.length >= 2);
            const blendedRes = await blendCpp({
              keywords: blendSeeds.length >= 2 ? blendSeeds : keywords,
              count: neededFallback * 3 + 10,
              preferCpp: savedSettings.preferCppBinary,
            });
            const fallbackNames = [];
            for (const nm of blendedRes.names || []) {
              if (fallbackNames.length >= neededFallback) break;
              const clean = String(nm || '').replace(/[^a-zA-Z]/g, '');
              const slug = nameChecker.toSlug(clean);
              if (clean.length < 3 || !slug || seenSlugs.has(slug)) continue;
              if (maxLetters > 0 && clean.length > maxLetters) continue;
              seenSlugs.add(slug);
              const display = clean.charAt(0).toUpperCase() + clean.slice(1);
              const meta = {
                archetype: likedNames.length > 0 ? 'Stem Blend' : 'C++17 Riff',
                rationale: likedNames.length > 0
                  ? `Phonetic stem blend inspired by ${likedNames.slice(0, 3).map((l) => l.name).join(', ')}`
                  : 'C++17 blended candidate',
                note: '',
                reaction: null,
                source: blendedRes.engine,
              };
              metaBySlug.set(slug, meta);
              fallbackNames.push({
                name: display,
                slug,
                archetype: meta.archetype,
                syllables: nameChecker.countSyllables(clean),
                sigil: nameChecker.pronunciationSigil(clean),
                ...meta,
              });
            }
            // Backfill from oraclePoolCpp if blend didn't reach count
            if (fallbackNames.length < neededFallback) {
              const extraRes = await oraclePoolCpp({
                count: (neededFallback - fallbackNames.length) * 3 + 12,
                keywords: blendSeeds.length > 0 ? blendSeeds : keywords,
                minSyllables: 1,
                maxSyllables: maxLetters > 0 && maxLetters <= 6 ? 2 : 3,
                preferCpp: savedSettings.preferCppBinary,
              });
              for (const c of extraRes.candidates || []) {
                if (fallbackNames.length >= neededFallback) break;
                const clean = String(c.name || '').replace(/[^a-zA-Z]/g, '');
                const slug = nameChecker.toSlug(clean);
                if (clean.length < 3 || !slug || seenSlugs.has(slug)) continue;
                if (maxLetters > 0 && clean.length > maxLetters) continue;
                seenSlugs.add(slug);
                const meta = {
                  archetype: c.archetype || 'Oracle Riff',
                  rationale: 'Synthesized via C++17 Oracle Pool',
                  note: '',
                  reaction: null,
                  source: extraRes.engine,
                };
                metaBySlug.set(slug, meta);
                fallbackNames.push({
                  ...c,
                  name: clean.charAt(0).toUpperCase() + clean.slice(1),
                  slug,
                  ...meta,
                });
              }
            }
            rawPool.push(...fallbackNames);

            const likedLabel = likedNames.length > 0
              ? ` inspired by ${likedNames.slice(0, 4).map((l) => l.name).join(', ')}`
              : '';
            if (aiSuggestionsAdded === 0) {
              assistantReply = `${assistantReply}Generated ${fallbackNames.length} candidate(s) using C++17 phonetic stem-blending${likedLabel}${maxLetters > 0 ? ` (≤${maxLetters} letters)` : ''}.`.trim();
            }
          }

          if (!assistantReply) {
            assistantReply = rawPool.length > 0
              ? `Here are ${rawPool.length} new verified candidate(s) riffing on your shortlist.`
              : 'No new unique candidates matched those constraints. Try widening the letter limit or liking a few more names.';
          }
        }

        // 1.5 Optional C++17 2-5L Brute-Force Domain Search
        let bfAddedCount = 0;
        if (includeBruteforce2to5 && !signal.aborted) {
          const bfTld = String(body.bruteforceTld || tlds[0] || 'com').toLowerCase().replace(/^\.+/, '') || 'com';
          send('phase', {
            phase: 'bruteforce',
            message: `C++17 brute-forcing available ${bruteforceMinLen}–${bruteforceMaxLen} letter .${bfTld} domains...`,
          });
          const bfRes = await bruteforceDomainsCpp({
            minLen: bruteforceMinLen,
            maxLen: bruteforceMaxLen,
            tld: bfTld,
            count: bruteforceCount,
            maxProbes: bruteforceMaxProbes,
            pronounceable: bruteforcePronounceable,
            random: true,
            preferCpp: savedSettings.preferCppBinary,
          });
          for (const c of bfRes.candidates || []) {
            const clean = String(c.slug || c.name || '').replace(/[^a-zA-Z0-9]/g, '');
            const slug = nameChecker.toSlug(clean);
            if (!slug || seenSlugs.has(slug)) continue;
            seenSlugs.add(slug);
            bfAddedCount++;
            const display = clean.charAt(0).toUpperCase() + clean.slice(1);
            const meta = {
              archetype: '2–5L Brute-Force',
              rationale: `Found open .${bfTld} via C++17 2–5L brute-force (${bfRes.engine})`,
              note: `2–5L .${bfTld} brute-force`,
              reaction: null,
              source: bfRes.engine,
            };
            metaBySlug.set(slug, meta);
            rawPool.push({
              name: display,
              slug,
              syllables: c.syllables || nameChecker.countSyllables(clean),
              sigil: c.sigil || nameChecker.pronunciationSigil(clean),
              ...meta,
            });
          }
          const bfNote = bfAddedCount > 0
            ? `Added ${bfAddedCount} discovered ${bruteforceMinLen}–${bruteforceMaxLen} letter .${bfTld} domain(s) via C++17 brute-force.`
            : `Brute-force probe scanned ${bruteforceMaxProbes} .${bfTld} candidates (${bruteforceMinLen}–${bruteforceMaxLen}L) and found no additional open names in this pass.`;
          assistantReply = assistantReply ? `${assistantReply}\n\n${bfNote}` : bfNote;
        }

        // 2. Live namespace verification for new pool
        let verifiedResults = [];
        if (rawPool.length > 0 && !signal.aborted) {
          send('phase', {
            phase: 'verifying',
            message: `Verifying ${rawPool.length} new candidate(s) across DNS/RDAP, GitHub & registries...`,
          });

          const githubToken = (body.githubToken && body.githubToken !== MASKED_SECRET)
            ? body.githubToken
            : savedSettings.githubToken;
          const usptoCsvPath = body.usptoCsvPath !== undefined ? body.usptoCsvPath : savedSettings.usptoCsvPath;

          const verification = await nameChecker.verifyCandidatePool(rawPool, {
            tlds,
            registries,
            marketChecks,
            githubToken,
            githubRepoSearch,
            usptoCsvPath,
            concurrency: 5,
            signal,
            onProgress: (ev) => {
              if (ev.type === 'candidate_stage1') send('candidate_stage1', ev);
              else if (ev.type === 'stage2_start') send('stage2_start', ev);
              else if (ev.type === 'candidate_stage2') send('candidate_stage2', ev);
            },
          });

          // Explicitly re-attach custom metadata so nothing is lost during verification
          verifiedResults = (verification.results || []).map((rec) => {
            const slug = nameChecker.toSlug(rec.slug || rec.name);
            const meta = metaBySlug.get(slug) || {};
            return {
              ...rec,
              archetype: meta.archetype || rec.archetype,
              rationale: meta.rationale || rec.rationale || '',
              note: meta.note || '',
              reaction: meta.reaction || null,
              source: meta.source || rec.source || '',
            };
          });
        }

        send('complete', {
          reply: assistantReply,
          verifiedResults,
          fallbackUsed,
        });
      });
    }

    if (action === 'stream-run') {
      return createSseStream(request, async ({ send, signal }) => {
        const pitch = String(body.pitch || 'A deck-building game where you collect creatures and powers and battle in a MOBA').trim();
        const title = String(body.title || pitch.slice(0, 60) || 'Namespace Oracle Run').trim();
        const mode = ['hybrid', 'cpp', 'custom'].includes(body.mode) ? body.mode : 'hybrid';
        const poolSize = Math.max(5, Math.min(777, Number(body.poolSize) || 50));
        const llmShare = mode === 'hybrid' ? Math.max(0, Math.min(100, Number(body.llmShare ?? 40))) : 0;
        const archetypes = Array.isArray(body.archetypes) && body.archetypes.length > 0
          ? body.archetypes
          : DEFAULT_ARCHETYPES;
        const keywords = Array.isArray(body.keywords)
          ? body.keywords
          : String(body.keywords || '').split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
        const minSyllables = Number(body.minSyllables) || 0;
        const maxSyllables = Number(body.maxSyllables) || 0;
        const tlds = Array.isArray(body.tlds) ? body.tlds : nameChecker.DEFAULT_TLDS;
        const registries = Array.isArray(body.registries) ? body.registries : nameChecker.DEFAULT_REGISTRIES;
        const marketChecks = body.marketChecks !== false;
        const githubRepoSearch = Boolean(body.githubRepoSearch);
        const enableAiCritique = body.enableAiCritique !== false && mode !== 'cpp';

        send('phase', { phase: 'generating', message: `Synthesizing ${poolSize} candidate names (${mode.toUpperCase()})...` });

        let rawPool = [];
        const seenSlugs = new Set();
        let notice = '';

        if (mode === 'custom') {
          rawPool = parseCustomCandidateList(body.customCandidatesText || '').slice(0, 777);
          if (rawPool.length === 0) {
            throw new Error('Custom list contained no valid candidate names.');
          }
        } else {
          // 1. Optional LLM batch synthesis
          const targetLlmCount = Math.round((poolSize * llmShare) / 100);
          if (targetLlmCount > 0) {
            const perArch = Math.max(5, Math.ceil(targetLlmCount / archetypes.length));
            for (const arch of archetypes) {
              if (signal.aborted || rawPool.length >= targetLlmCount) break;
              const batchNeed = Math.min(40, Math.max(4, Math.min(perArch, targetLlmCount - rawPool.length)));
              try {
                const res = await chatCompletion(settings, {
                  jsonMode: true,
                  signal,
                  messages: [
                    {
                      role: 'system',
                      content:
                        'You are a computational namer and phonoaesthetician. Output ONLY JSON: {"names":[{"name":string,"rationale":string}]}. Names MUST be crisp single-token or tight compound brandable names (1-4 syllables, letters only, no spaces or punctuation). Invent distinctive, obscure-enough names likely to be unclaimed on .com/GitHub.',
                    },
                    {
                      role: 'user',
                      content: `Concept: ${pitch}\nArchetype: ${arch.name} (${arch.description || ''})\nKeywords: ${keywords.join(', ') || 'none'}\nGenerate ${batchNeed} distinct candidate names.`,
                    },
                  ],
                });
                const parsed = extractJsonPayload(res.content);
                const items = Array.isArray(parsed) ? parsed : (parsed?.names || []);
                for (const item of items) {
                  const candidateName = typeof item === 'string' ? item : item?.name;
                  const clean = String(candidateName || '').replace(/[^a-zA-Z0-9]/g, '');
                  const slug = nameChecker.toSlug(clean);
                  if (clean.length < 3 || !slug || seenSlugs.has(slug)) continue;
                  const syl = nameChecker.countSyllables(clean);
                  if (minSyllables && syl < minSyllables) continue;
                  if (maxSyllables && syl > maxSyllables) continue;
                  seenSlugs.add(slug);
                  rawPool.push({
                    name: clean.charAt(0).toUpperCase() + clean.slice(1),
                    archetype: arch.name,
                    syllables: syl,
                    sigil: nameChecker.pronunciationSigil(clean),
                    rationale: typeof item === 'object' ? String(item.rationale || '') : '',
                    source: 'llm',
                  });
                }
                send('generation_progress', { current: rawPool.length, target: poolSize, source: 'llm', archetype: arch.name });
              } catch (err) {
                notice = `LLM generation skipped/fell back to C++17 engine (${err?.message || 'LLM unreachable'}).`;
                send('notice', { level: 'warn', message: notice });
                break;
              }
            }
          }

          // 2. Backfill remainder (or 100%) via C++17 --oracle-pool
          const remaining = poolSize - rawPool.length;
          if (remaining > 0 && !signal.aborted) {
            const cppRes = await oraclePoolCpp({
              count: remaining + 20,
              keywords,
              archetypes: archetypes.map((a) => a.name),
              minSyllables,
              maxSyllables,
              preferCpp: savedSettings.preferCppBinary,
            });
            for (const c of cppRes.candidates) {
              if (rawPool.length >= poolSize) break;
              const slug = nameChecker.toSlug(c.name);
              if (!slug || seenSlugs.has(slug)) continue;
              seenSlugs.add(slug);
              rawPool.push({ ...c, source: cppRes.engine });
            }
            send('generation_progress', { current: rawPool.length, target: poolSize, source: cppRes.engine });
          }
        }

        const byArchetype = {};
        for (const c of rawPool) {
          byArchetype[c.archetype] = (byArchetype[c.archetype] || 0) + 1;
        }
        send('pool_ready', { total: rawPool.length, byArchetype, notice });

        // Phase 3: Live Registry Verification
        send('phase', { phase: 'verifying', message: `Running DNS/RDAP/WHOIS, GitHub, NPM/PyPI/Crates & Store checks across ${rawPool.length} candidates...` });

        const githubToken = (body.githubToken && body.githubToken !== MASKED_SECRET)
          ? body.githubToken
          : savedSettings.githubToken;
        const usptoCsvPath = body.usptoCsvPath !== undefined ? body.usptoCsvPath : savedSettings.usptoCsvPath;

        const verification = await nameChecker.verifyCandidatePool(rawPool, {
          tlds,
          registries,
          marketChecks,
          githubToken,
          githubRepoSearch,
          usptoCsvPath,
          concurrency: rawPool.length > 100 ? 6 : 5,
          signal,
          onProgress: (ev) => {
            if (ev.type === 'uspto_done') send('uspto_done', ev);
            else if (ev.type === 'candidate_stage1') send('candidate_stage1', ev);
            else if (ev.type === 'stage2_start') send('stage2_start', ev);
            else if (ev.type === 'candidate_stage2') send('candidate_stage2', ev);
          },
        });

        // Phase 4: Optional AI Executive Critique on verified top survivors
        let aiSummary = '';
        let aiTopPicks = [];
        if (enableAiCritique && !signal.aborted && verification.results.length > 0) {
          send('phase', { phase: 'critique', message: 'Requesting AI Phonoaesthetic & Brand Critique on top survivors...' });
          const finalists = verification.results.slice(0, 15).map((r) => ({
            rank: r.rank,
            name: r.name,
            archetype: r.archetype,
            score: r.score,
            sigil: r.sigil,
            tm: r.tmProbability,
            recommendation: r.recommendation,
          }));
          try {
            const res = await chatCompletion(settings, {
              jsonMode: true,
              signal,
              messages: [
                {
                  role: 'system',
                  content:
                    'You are a Principal Brand Strategist. Respond with JSON ONLY: {"executiveSummary":string,"topPicks":[{"name":string,"whyItWins":string,"positioningTagline":string}]}. Pick up to 5 winning names strictly from the provided verified finalists.',
                },
                {
                  role: 'user',
                  content: `Concept Pitch: ${pitch}\nVerified Top Finalists:\n${JSON.stringify(finalists, null, 2)}`,
                },
              ],
            });
            const parsed = extractJsonPayload(res.content);
            if (parsed && parsed.executiveSummary) {
              aiSummary = String(parsed.executiveSummary);
              aiTopPicks = Array.isArray(parsed.topPicks) ? parsed.topPicks.slice(0, 5) : [];
            }
          } catch {
            // Silently ignore critique if LLM is unavailable
          }
        }

        const aiMarkdownBlock = aiSummary
          ? `${aiSummary}\n\n${aiTopPicks.map((p, i) => `${i + 1}. **${p.name}** — *${p.positioningTagline || ''}*: ${p.whyItWins || ''}`).join('\n')}`
          : '';

        const markdown = nameChecker.renderSurvivalReportMarkdown(verification, {
          title,
          pitch,
          aiSummary: aiMarkdownBlock,
        });

        const saved = await saveOracleRun({
          title,
          pitch,
          mode,
          keywords,
          archetypes,
          ...verification,
          aiSummary,
          aiTopPicks,
          markdown,
          notice,
        });

        send('complete', { run: saved });
      });
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err?.message || 'Oracle API failed' }, { status: 500 });
  }
}
