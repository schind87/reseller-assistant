import { NextResponse } from "next/server";
import { z } from "zod";
import { getProfileByEmail, normalizeEmail } from "@/lib/auth/otp";

const bodySchema = z.object({
  email: z.string().min(3),
});

export async function POST(request: Request) {
  try {
    const json = await request.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ hasPin: false });
    }

    const email = normalizeEmail(parsed.data.email);
    if (!email.includes("@")) {
      return NextResponse.json({ hasPin: false });
    }

    const profile = await getProfileByEmail(email);
    return NextResponse.json({
      hasPin: Boolean(profile?.pin_hash),
    });
  } catch {
    return NextResponse.json({ hasPin: false });
  }
}
