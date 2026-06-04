'use client';

import { useState, useRef } from 'react';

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

const SPEAKER_COLORS: Record<string, string> = {
  A: 'bg-blue-100 text-blue-700',
  B: 'bg-purple-100 text-purple-700',
  C: 'bg-green-100 text-green-700',
  D: 'bg-orange-100 text-orange-700',
  E: 'bg-pink-100 text-pink-700',
};

function speakerColor(speaker: string): string {
  return SPEAKER_COLORS[speaker] ?? 'bg-gray-100 text-gray-700';
}

type Phase = 'idle' | 'uploading' | 'submitting' | 'polling' | 'done' | 'error';

export default function Page() {
  const [url, setUrl] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [result, setResult] = useState<TranscriptResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [fileName, setFileName] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const busy = phase === 'uploading' || phase === 'submitting' || phase === 'polling';

  async function poll(id: string) {
    try {
      const res = await fetch(`/api/transcript/${id}`);
      const data = await res.json() as TranscriptResult & { error?: string };

      if (!res.ok) throw new Error(data.error ?? 'Request failed');

      if (data.status === 'completed') {
        setResult(data);
        setPhase('done');
        return;
      }
      if (data.status === 'error') {
        throw new Error(data.error ?? 'Transcription failed');
      }

      pollTimer.current = setTimeout(() => poll(id), 3000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong');
      setPhase('error');
    }
  }

  async function submitAudioUrl(audioUrl: string) {
    setPhase('submitting');
    setResult(null);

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

    try {
      await submitAudioUrl(url.trim());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong');
      setPhase('error');
    }
  }

  async function handleFile(file: File) {
    if (busy) return;
    if (pollTimer.current) clearTimeout(pollTimer.current);
    setResult(null);
    setErrorMsg('');
    setFileName(file.name);
    setUrl('');
    setPhase('uploading');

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

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    if (!busy) setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragging(false);
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }

  function handleFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    e.target.value = '';
  }

  const statusLabel: Partial<Record<Phase, string>> = {
    uploading: 'Uploading file…',
    submitting: 'Submitting to AssemblyAI…',
    polling: 'Transcribing — this usually takes 1–3 minutes…',
  };

  return (
    <main className="min-h-screen py-14 px-4">
      <div className="max-w-2xl mx-auto">

        {/* Header */}
        <div className="mb-10">
          <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Transcript</h1>
          <p className="mt-1 text-gray-500 text-sm">
            Paste an audio link or drop a file to get a speaker-labeled transcript and AI summary.
          </p>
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
              hover:bg-indigo-700 active:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed
              transition-colors"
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
            relative flex flex-col items-center justify-center gap-2 mb-8
            rounded-xl border-2 border-dashed px-6 py-10 text-center
            transition-colors cursor-pointer
            ${busy ? 'cursor-not-allowed opacity-60' : 'hover:border-indigo-400 hover:bg-indigo-50'}
            ${isDragging ? 'border-indigo-500 bg-indigo-50' : 'border-gray-300 bg-white'}
          `}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,video/*"
            className="hidden"
            onChange={handleFileInput}
            disabled={busy}
          />
          <div className="text-3xl select-none">
            {isDragging ? '📂' : '🎵'}
          </div>
          {fileName ? (
            <p className="text-sm font-medium text-indigo-600">{fileName}</p>
          ) : (
            <p className="text-sm text-gray-500">
              Drop an audio file here, or <span className="text-indigo-600 font-medium">browse</span>
            </p>
          )}
          <p className="text-xs text-gray-400">MP3, MP4, WAV, M4A, and more</p>
        </div>

        {/* Status */}
        {busy && statusLabel[phase] && (
          <StatusBar>{statusLabel[phase]}</StatusBar>
        )}
        {phase === 'error' && (
          <div className="flex items-start gap-3 p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 mb-6">
            <span className="mt-0.5">✕</span>
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Results */}
        {result && phase === 'done' && (
          <div className="space-y-5">

            {result.summary && (
              <section className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
                <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-3">
                  Summary
                </h2>
                <div className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                  {result.summary}
                </div>
              </section>
            )}

            <section className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-4">
                Transcript
              </h2>
              {result.utterances.length > 0 ? (
                <div className="space-y-4">
                  {result.utterances.map((u, i) => (
                    <div key={i} className="flex gap-3 items-start">
                      <div className="flex flex-col items-center gap-1 pt-0.5 flex-shrink-0 w-20">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${speakerColor(u.speaker)}`}>
                          {u.speaker}
                        </span>
                        <span className="text-xs text-gray-400 tabular-nums">
                          {formatTime(u.start)}
                        </span>
                      </div>
                      <p className="text-sm text-gray-800 leading-relaxed flex-1">{u.text}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                  {result.text}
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
