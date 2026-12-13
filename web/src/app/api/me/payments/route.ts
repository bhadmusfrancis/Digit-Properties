import { NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db';
import { getSession } from '@/lib/get-session';
import Payment from '@/models/Payment';

export async function GET(req: Request) {
  const session = await getSession(req);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  await dbConnect();
  const payments = await Payment.find({ userId: session.user.id })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  return NextResponse.json({
    payments: payments.map((p) => ({
      _id: p._id.toString(),
      amount: Number(p.amount),
      purpose: p.purpose != null ? String(p.purpose) : undefined,
      gateway: p.gateway != null ? String(p.gateway) : undefined,
      status: String(p.status),
      createdAt: new Date(p.createdAt).toISOString(),
    })),
  });
}
