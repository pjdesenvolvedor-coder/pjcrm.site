/**
 * /api/send-delivery
 *
 * Envio de mensagem de entrega de acesso com botões de cópia.
 * Usa DIRETAMENTE a função sendWhatsAppDeliveryCredentialsButtonsDirect
 * de flow-product-delivery.ts — a mesma função comprovada usada nos Flows de pagamento.
 */
import { NextResponse } from 'next/server';
import { sendWhatsAppDeliveryCredentialsButtonsDirect } from '@/lib/flow-product-delivery';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const {
      message,
      phoneNumber,
      token,
      email,
      password,
    }: {
      message: string;
      phoneNumber: string;
      token: string;
      email?: string;
      password?: string;
    } = body;

    if (!message || !phoneNumber || !token) {
      return NextResponse.json(
        { error: 'message, phoneNumber e token são obrigatórios' },
        { status: 400 }
      );
    }

    console.log(`[send-delivery] phone=${phoneNumber} email=${!!email} password=${!!password}`);

    const ok = await sendWhatsAppDeliveryCredentialsButtonsDirect({
      serverUrl: 'https://travelflow.uazapi.com',
      instanceToken: token,
      recipient: phoneNumber,
      text: message,
      email: email || '',
      password: password || '',
    });

    if (!ok) {
      return NextResponse.json({ success: false, error: 'UAZAPI retornou erro' }, { status: 500 });
    }

    return NextResponse.json({ success: true });

  } catch (err: any) {
    console.error('[send-delivery] Erro interno:', err?.message || err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Erro interno' },
      { status: 500 }
    );
  }
}
