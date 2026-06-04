import { NextRequest, NextResponse } from 'next/server';
import { AssemblyAI } from 'assemblyai';
import { db } from '@/lib/firebase-admin';

const client = new AssemblyAI({ apiKey: process.env.ASSEMBLYAI_API_KEY! });

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;

    // Return cached result if already complete
    const cached = await db.collection('transcripts').doc(id).get();
    if (cached.exists && cached.data()?.status === 'completed') {
      return NextResponse.json(cached.data());
    }

    const transcript = await client.transcripts.get(id);

    if (transcript.status === 'error') {
      await db.collection('transcripts').doc(id).update({ status: 'error', error: transcript.error });
      return NextResponse.json({ status: 'error', error: transcript.error });
    }

    if (transcript.status !== 'completed') {
      return NextResponse.json({ status: transcript.status });
    }

    // Generate summary via LLM Gateway (best-effort)
    let summary = '';
    if (transcript.text) {
      try {
        const summaryRes = await fetch(
          'https://llm-gateway.assemblyai.com/v1/chat/completions',
          {
            method: 'POST',
            headers: {
              Authorization: process.env.ASSEMBLYAI_API_KEY!,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model: 'claude-sonnet-4-6',
              messages: [
                {
                  role: 'system',
                  content:
                    'Produce a concise 3-5 bullet point summary of this transcript. Format each bullet starting with "• ".',
                },
                { role: 'user', content: transcript.text },
              ],
              max_tokens: 500,
            }),
          },
        );
        if (summaryRes.ok) {
          const summaryData = await summaryRes.json();
          summary = summaryData.choices?.[0]?.message?.content ?? '';
        }
      } catch (summaryErr) {
        console.error('Summary error (non-fatal):', summaryErr);
      }
    }

    const result = {
      id,
      status: 'completed',
      text: transcript.text ?? '',
      utterances: transcript.utterances ?? [],
      summary,
      audioUrl: cached.data()?.audioUrl ?? '',
      createdAt: cached.data()?.createdAt ?? '',
      completedAt: new Date().toISOString(),
    };

    await db.collection('transcripts').doc(id).set(result);

    return NextResponse.json(result);
  } catch (err) {
    console.error('Get transcript error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to get transcript' },
      { status: 500 },
    );
  }
}
