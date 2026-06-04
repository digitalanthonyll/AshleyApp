import { NextRequest, NextResponse } from 'next/server';
import { AssemblyAI } from 'assemblyai';
import { db } from '@/lib/firebase-admin';

const client = new AssemblyAI({ apiKey: process.env.ASSEMBLYAI_API_KEY! });

export async function POST(req: NextRequest) {
  try {
    const { audioUrl } = await req.json();

    if (!audioUrl || typeof audioUrl !== 'string') {
      return NextResponse.json({ error: 'audioUrl is required' }, { status: 400 });
    }

    const job = await client.transcripts.submit({
      audio: audioUrl,
      speech_models: ['universal-3-pro', 'universal-2'],
      speaker_labels: true,
    });

    await db.collection('transcripts').doc(job.id).set({
      id: job.id,
      audioUrl,
      status: 'processing',
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ id: job.id });
  } catch (err) {
    console.error('Submit error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Submission failed' },
      { status: 500 },
    );
  }
}
