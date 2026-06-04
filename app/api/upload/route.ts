import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const blob = await req.blob();

    const uploadRes = await fetch('https://api.assemblyai.com/v2/upload', {
      method: 'POST',
      headers: {
        Authorization: process.env.ASSEMBLYAI_API_KEY!,
        'Content-Type': 'application/octet-stream',
      },
      body: blob,
    });

    if (!uploadRes.ok) {
      const text = await uploadRes.text();
      throw new Error(`AssemblyAI upload failed: ${text}`);
    }

    const { upload_url } = await uploadRes.json() as { upload_url: string };
    return NextResponse.json({ audioUrl: upload_url });
  } catch (err) {
    console.error('Upload error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Upload failed' },
      { status: 500 },
    );
  }
}
