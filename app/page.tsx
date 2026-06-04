'use client';

import { useState, useRef, useMemo } from 'react';
import Image from 'next/image';

interface Utterance {
  speaker: string;
  text: string;
  start: number;
  end: number;
}

interface TranscriptResult {
  id: string;
  status: string;
  text: string;
  utterances: Utterance[];
  summary: string;
  audioUrl: string;
  error?: string;
}

function formatTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60).toString().padStart(2, '0');
  const s = (total % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlight(text: string, query: string): React.ReactNode {
  if (!query.trim()) return text;
  const parts = text.split(new RegExp(`(${escapeRegex(query)})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === query.toLowerCase() ? (
          <mark key={i} className="bg-yellow-200 text-gray-900 rounded-sm px-0.5">{part}</mark>
        ) : (
          part
        )
      )}
    </>
  );
}

function countMatches(text: string, query: string): number {
  if (!query.trim()) return 0;
  return (text.match(new RegExp(escapeRegex(query), 'gi')) ?? []).length;
}

const SPEAKER_COLORS: Record<string, string> = {
  A: 'bg-blue-100 text-blue-700',
  B: 'bg-purple-100 text-purple-700',
  C: 'bg-green-100 text-green-700',
  D: 'bg-orange-100 text-orange-700',
  E: 'bg-pink-100 text-pink-700',
};

function speakerColor(s: string): string {
  return SPEAKER_COLORS[s] ?? 'bg-gray-100 text-gray-700';
}

type Phase = 'idle' | 'uploading' | 'submitting' | 'polling' | 'done' | 'error';

export default function Page() {
  const [url, setUrl] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [result, setResult] = useState<TranscriptResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [fileName, setFileName] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const busy = phase === 'uploading' || phase === 'submitting' || phase === 'polling';

  // Total match count across all utterances + summary
  const matchCount = useMemo(() => {
    if (!result || !searchQuery.trim()) return 0;
    const inSummary = countMatches(result.summary, searchQuery);
    const inUtterances = result.utterances.reduce(
      (acc, u) => acc + countMatches(u.text, searchQuery),
      0,
    );
    const inText = result.utterances.length === 0
      ? countMatches(result.text, searchQuery)
      : 0;
    return inSummary + inUtterances + inText;
  }, [result, searchQuery]);

  async function poll(id: string) {
    try {
      const res = await fetch(`/api/transcript/${id}`);
      const data = await res.json() as TranscriptResult;
      if (!res.ok) throw new Error(data.error ?? 'Request failed');
      if (data.status === 'completed') { setResult(data); setPhase('done'); return; }
      if (data.status === 'error') throw new Error(data.error ?? 'Transcription failed');
      pollTimer.current = setTimeout(() => poll(id), 3000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong');
      setPhase('error');
    }
  }

  async function submitAudioUrl(audioUrl: string) {
    setPhase('submitting');
    setResult(null);
    setSearchQuery('');
    const res = await fetch('/api/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioUrl }),
    });
    const data = await res.json() as { id?: string; error?: string };
    if (!res.ok) throw new Error(data.error ?? 'Submission failed');
    setPhase('polling');
    pollTimer.current = setTimeout(() => poll(data.id!), 3000);
  }

  async function handleUrlSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim() || busy) return;
    if (pollTimer.current) clearTimeout(pollTimer.current);
    setFileName('');
    setErrorMsg('');
    try { await submitAudioUrl(url.trim()); }
    catch (err) { setErrorMsg(err instanceof Error ? err.message : 'Something went wrong'); setPhase('error'); }
  }

  async function handleFile(file: File) {
    if (busy) return;
    if (pollTimer.current) clearTimeout(pollTimer.current);
    setResult(null); setErrorMsg(''); setFileName(file.name); setUrl(''); setPhase('uploading');
    try {
      const uploadRes = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      const uploadData = await uploadRes.json() as { audioUrl?: string; error?: string };
      if (!uploadRes.ok) throw new Error(uploadData.error ?? 'Upload failed');
      await submitAudioUrl(uploadData.audioUrl!);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong');
      setPhase('error');
    }
  }

  function handleDragOver(e: React.DragEvent) { e.preventDefault(); if (!busy) setIsDragging(true); }
  function handleDragLeave(e: React.DragEvent) { if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsDragging(false); }
  function handleDrop(e: React.DragEvent) { e.preventDefault(); setIsDragging(false); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }
  function handleFileInput(e: React.ChangeEvent<HTMLInputElement>) { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ''; }

  const statusLabel: Partial<Record<Phase, string>> = {
    uploading: 'Uploading file…',
    submitting: 'Submitting to AssemblyAI…',
    polling: 'Transcribing — this usually takes 1–3 minutes…',
  };

  return (
    <main className="min-h-screen py-14 px-4">
      <div className="max-w-2xl mx-auto">

        {/* Header */}
        <div className="flex items-center gap-4 mb-10">
          <Image
            src="/ashleyapphero.png"
            alt="Ashley"
            width={56}
            height={56}
            className="rounded-full object-cover ring-2 ring-indigo-200 flex-shrink-0"
          />
          <div>
            <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Ashley&apos;s App</h1>
            <p className="mt-0.5 text-gray-500 text-sm">
              Paste an audio link or drop a file to get a transcript with speaker labels and AI summary.
            </p>
          </div>
        </div>

        {/* URL input */}
        <form onSubmit={handleUrlSubmit} className="flex gap-3 mb-4">
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com/recording.mp3"
            disabled={busy}
            className="flex-1 px-4 py-2.5 text-sm border border-gray-300 rounded-lg shadow-sm
              focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent
              disabled:bg-gray-50 disabled:text-gray-400 placeholder-gray-400"
          />
          <button
            type="submit"
            disabled={!url.trim() || busy}
            className="px-5 py-2.5 text-sm font-medium text-white bg-indigo-600 rounded-lg shadow-sm
              hover:bg-indigo-700 active:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Transcribe
          </button>
        </form>

        {/* Divider */}
        <div className="flex items-center gap-3 mb-4">
          <div className="flex-1 h-px bg-gray-200" />
          <span className="text-xs text-gray-400 font-medium">or drop a file</span>
          <div className="flex-1 h-px bg-gray-200" />
        </div>

        {/* Drop zone */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => !busy && fileInputRef.current?.click()}
          className={`
            flex flex-col items-center justify-center gap-2 mb-8
            rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors
            ${busy ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:border-indigo-400 hover:bg-indigo-50'}
            ${isDragging ? 'border-indigo-500 bg-indigo-50' : 'border-gray-300 bg-white'}
          `}
        >
          <input ref={fileInputRef} type="file" accept="audio/*,video/*" className="hidden" onChange={handleFileInput} disabled={busy} />
          <div className="text-3xl select-none">{isDragging ? '📂' : '🎵'}</div>
          {fileName
            ? <p className="text-sm font-medium text-indigo-600">{fileName}</p>
            : <p className="text-sm text-gray-500">Drop an audio file here, or <span className="text-indigo-600 font-medium">browse</span></p>
          }
          <p className="text-xs text-gray-400">MP3, MP4, WAV, M4A, and more</p>
        </div>

        {/* Status */}
        {busy && statusLabel[phase] && <StatusBar>{statusLabel[phase]}</StatusBar>}
        {phase === 'error' && (
          <div className="flex items-start gap-3 p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 mb-6">
            <span className="mt-0.5">✕</span><span>{errorMsg}</span>
          </div>
        )}

        {/* Results */}
        {result && phase === 'done' && (
          <div className="space-y-5">

            {/* Search */}
            <div className="relative">
              <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
                <svg className="h-4 w-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
                </svg>
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search phrases…"
                className="w-full pl-9 pr-24 py-2.5 text-sm border border-gray-300 rounded-lg shadow-sm
                  focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent placeholder-gray-400"
              />
              {searchQuery && (
                <div className="absolute inset-y-0 right-3 flex items-center gap-2">
                  <span className="text-xs text-gray-400 tabular-nums">
                    {matchCount} {matchCount === 1 ? 'match' : 'matches'}
                  </span>
                  <button
                    onClick={() => setSearchQuery('')}
                    className="text-gray-400 hover:text-gray-600"
                    aria-label="Clear search"
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>

            {/* Summary */}
            {result.summary && (
              <section className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
                <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-3">Summary</h2>
                <div className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                  {highlight(result.summary, searchQuery)}
                </div>
              </section>
            )}

            {/* Transcript */}
            <section className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-4">Transcript</h2>
              {result.utterances.length > 0 ? (
                <div className="space-y-4">
                  {result.utterances.map((u, i) => {
                    const hasMatch = searchQuery.trim() && countMatches(u.text, searchQuery) > 0;
                    return (
                      <div
                        key={i}
                        className={`flex gap-3 items-start rounded-lg transition-colors ${
                          searchQuery.trim() ? (hasMatch ? 'bg-yellow-50 -mx-2 px-2 py-1' : 'opacity-40') : ''
                        }`}
                      >
                        <div className="flex flex-col items-center gap-1 pt-0.5 flex-shrink-0 w-20">
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${speakerColor(u.speaker)}`}>
                            {u.speaker}
                          </span>
                          <span className="text-xs text-gray-400 tabular-nums">{formatTime(u.start)}</span>
                        </div>
                        <p className="text-sm text-gray-800 leading-relaxed flex-1">
                          {highlight(u.text, searchQuery)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                  {highlight(result.text, searchQuery)}
                </p>
              )}
            </section>

          </div>
        )}
      </div>
    </main>
  );
}

function StatusBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 p-4 rounded-lg bg-indigo-50 border border-indigo-200 text-sm text-indigo-700 mb-6">
      <span className="inline-block h-4 w-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin flex-shrink-0" />
      {children}
    </div>
  );
}
